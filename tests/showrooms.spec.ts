import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AudioDiagnostics } from '../src/assets/GameAudio';
import type { ShowroomId } from '../src/assets/AssetCatalog';

interface ShowroomDiagnostics {
  ready: boolean;
  showroom: ShowroomId;
  selectedId: string;
  frame: number;
  elapsed: number;
  paused: boolean;
  reducedMotion: boolean;
  renderer: { calls: number; triangles: number; geometries: number; textures: number };
  canvas: { clientWidth: number; clientHeight: number; width: number; height: number; dpr: number };
  audio: AudioDiagnostics;
}

interface ShowroomWindow extends Window {
  __THREE_SHOWROOM_DIAGNOSTICS__?: ShowroomDiagnostics;
  __THREE_SHOWROOM_TEST_HOOKS__?: {
    select(id: string): { state: string };
    setPausedForScreenshot(paused: boolean): void;
    setReducedMotion(enabled: boolean): void;
  };
  __FISHWATCH_AUDIO_DIAGNOSTICS__?: AudioDiagnostics;
}

const routes = [
  { id: 'mats', title: '材质墙', count: 15, secondId: 'rock' },
  { id: 'props', title: '装饰陈列', count: 12, secondId: 'driftwood' },
  { id: 'fx', title: '水景特效', count: 6, secondId: 'feeding-shower' },
  { id: 'render', title: '画质预设', count: 4, secondId: 'balanced' },
  { id: 'fish', title: '鱼类图库', count: 8, secondId: 'zebra-danio' },
  { id: 'aquarium', title: '鱼缸类型', count: 3, secondId: 'standard-30' },
] as const;

async function diagnostics(page: Page): Promise<ShowroomDiagnostics | undefined> {
  return page.evaluate(() => (window as unknown as ShowroomWindow).__THREE_SHOWROOM_DIAGNOSTICS__);
}

async function openShowroom(page: Page, id: string): Promise<void> {
  await page.goto(`/?show=${id}`);
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#loading-state')).toBeHidden();
  await expect.poll(async () => (await diagnostics(page))?.frame ?? 0).toBeGreaterThan(2);
}

async function saveEvidence(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const directory = path.resolve('artifacts/showrooms');
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, `${testInfo.project.name}-${name}.png`);
  await writeFile(file, await page.screenshot({ fullPage: true }));
  await testInfo.attach(`${testInfo.project.name}-${name}`, {
    path: file,
    contentType: 'image/png',
  });
}

for (const route of routes) {
  test(`${route.id} showroom renders, selects assets and fits the viewport`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));

    await openShowroom(page, route.id);
    await expect(page).toHaveTitle(/FishWatch2/);
    await expect(page.locator('.showroom-intro h1')).toHaveText(route.title);
    await expect(page.locator('.showroom-nav a[aria-current="page"]')).toHaveText(
      route.id === 'mats' ? '材质' : route.id === 'props' ? '造景' : route.id === 'fx' ? '特效'
        : route.id === 'render' ? '画质' : route.id === 'fish' ? '鱼类' : '鱼缸',
    );
    await expect(page.locator('.showroom-list [role="option"]')).toHaveCount(route.count);

    const initial = await diagnostics(page);
    expect(initial).toMatchObject({ ready: true, showroom: route.id });
    expect(initial?.renderer.calls).toBeGreaterThan(0);
    expect(initial?.renderer.triangles).toBeGreaterThan(0);
    expect(initial?.canvas.clientWidth).toBeGreaterThan(300);
    expect(initial?.canvas.clientHeight).toBeGreaterThan(250);
    expect(initial?.canvas.width).toBeGreaterThanOrEqual(initial?.canvas.clientWidth ?? 0);

    await page.locator('.showroom-list [role="option"]').nth(1).click();
    await expect.poll(async () => (await diagnostics(page))?.selectedId).toBe(route.secondId);
    await expect(page.locator('.showroom-list [role="option"]').nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#showroom-detail-index')).toContainText(`02 / ${String(route.count).padStart(2, '0')}`);

    if (route.id === 'render') {
      const balanced = await diagnostics(page);
      expect(balanced).toBeDefined();
      if (balanced) expect(balanced.canvas.width / balanced.canvas.clientWidth).toBeLessThanOrEqual(1.51);
    }

    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewport + 1);

    if (testInfo.project.name.includes('mobile')) {
      for (const locator of [
        page.locator('.showroom-nav a'),
        page.locator('.showroom-back'),
        page.locator('.showroom-tool'),
        page.locator('.showroom-list [role="option"]'),
      ]) {
        for (const control of await locator.all()) {
          const box = await control.boundingBox();
          expect(box).not.toBeNull();
          if (box) {
            expect(box.height).toBeGreaterThanOrEqual(44);
            expect(box.width).toBeGreaterThanOrEqual(44);
          }
        }
      }
    }

    await page.locator('#showroom-pause').click();
    await expect(page.locator('#showroom-pause')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await diagnostics(page))?.paused).toBe(true);
    const pausedAt = (await diagnostics(page))?.elapsed ?? 0;
    await page.waitForTimeout(150);
    expect((await diagnostics(page))?.elapsed).toBeCloseTo(pausedAt, 5);
    await saveEvidence(page, testInfo, route.id);
    expect(errors).toEqual([]);
  });
}

test('showroom ambience and SFX controls unlock and clean up playback', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await openShowroom(page, 'mats');

  await page.locator('#showroom-sfx').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as ShowroomWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.unlocked)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as ShowroomWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.loadedCount ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as ShowroomWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.failedCount)).toBe(0);

  await page.locator('#showroom-audio').click();
  await expect(page.locator('#showroom-audio')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await diagnostics(page))?.audio.ambienceId).toBe('planted-tank');
  await expect.poll(async () => (await diagnostics(page))?.audio.activeSources).toBeGreaterThan(0);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await diagnostics(page))?.audio.paused).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await diagnostics(page))?.audio.paused).toBe(false);

  await page.locator('#showroom-audio').click();
  await expect(page.locator('#showroom-audio')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await diagnostics(page))?.audio.ambienceId).toBeNull();
  await expect.poll(async () => (await diagnostics(page))?.audio.activeSources).toBe(0);
  expect(errors).toEqual([]);
});
