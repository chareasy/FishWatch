import { expect, test, type Page } from '@playwright/test';
import type { AudioDiagnostics, GameAudio } from '../src/assets/GameAudio';

interface AudioTestWindow extends Window {
  __audioTest?: GameAudio;
  __FISHWATCH_AUDIO_DIAGNOSTICS__?: AudioDiagnostics;
}

const browserErrors = new WeakMap<Page, string[]>();

async function diagnostics(page: Page): Promise<AudioDiagnostics | undefined> {
  return page.evaluate(
    () => (window as unknown as AudioTestWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__,
  );
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  // A tiny same-origin document lets Vite serve the real module and WAV assets
  // without booting (or depending on) the game canvas and showroom pages.
  await page.route('**/__audio_test__', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html><body style="margin:0;min-height:100vh"></body></html>',
  }));
  await page.goto('/__audio_test__');
  await page.evaluate(async () => {
    const modulePath = '/src/assets/GameAudio.ts';
    const audioModule = await import(modulePath) as typeof import('../src/assets/GameAudio');
    (window as unknown as AudioTestWindow).__audioTest = new audioModule.GameAudio();
  });
  await expect.poll(() => diagnostics(page)).toMatchObject({
    unlocked: false,
    muted: false,
    paused: false,
    ambienceId: null,
    loadedCount: 0,
    failedCount: 0,
    activeSources: 0,
  });
});

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.dispose();
  }).catch(() => undefined);
  expect(browserErrors.get(page) ?? []).toEqual([]);
});

test('first pointer gesture unlocks audio and SFX caching caps polyphony at four', async ({ page }) => {
  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.playSfx('growth-chime');
  });
  expect((await diagnostics(page))?.unlocked).toBe(false);
  expect((await diagnostics(page))?.loadedCount).toBe(0);

  await page.locator('body').click({ position: { x: 20, y: 20 } });
  await expect.poll(async () => (await diagnostics(page))?.unlocked).toBe(true);

  await page.evaluate(() => {
    const audio = (window as unknown as AudioTestWindow).__audioTest;
    for (let index = 0; index < 6; index += 1) audio?.playSfx('growth-chime');
  });

  await expect.poll(async () => (await diagnostics(page))?.activeSources).toBe(4);
  expect(await diagnostics(page)).toMatchObject({ loadedCount: 1, failedCount: 0 });
});

test('keyboard gesture unlocks ambience, switches smoothly, and stops cleanly', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect.poll(async () => (await diagnostics(page))?.unlocked).toBe(true);

  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.playAmbience('underwater-flow');
  });
  await expect.poll(async () => (await diagnostics(page))?.activeSources).toBe(1);
  expect(await diagnostics(page)).toMatchObject({
    ambienceId: 'underwater-flow',
    loadedCount: 1,
    failedCount: 0,
  });

  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.playAmbience('planted-tank');
  });
  await expect.poll(async () => (await diagnostics(page))?.loadedCount).toBe(2);
  expect((await diagnostics(page))?.ambienceId).toBe('planted-tank');
  // The old bed fades for 350 ms while the new loop remains active.
  await expect.poll(async () => (await diagnostics(page))?.activeSources).toBe(1);

  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.stopAmbience();
  });
  expect((await diagnostics(page))?.ambienceId).toBeNull();
  await expect.poll(async () => (await diagnostics(page))?.activeSources).toBe(0);
});

test('mute, pause, and dispose update diagnostics without runtime errors', async ({ page }) => {
  await page.locator('body').click({ position: { x: 20, y: 20 } });
  await expect.poll(async () => (await diagnostics(page))?.unlocked).toBe(true);

  await page.evaluate(() => {
    (window as unknown as AudioTestWindow).__audioTest?.playAmbience('night-tank');
  });
  await expect.poll(async () => (await diagnostics(page))?.activeSources).toBe(1);

  await page.evaluate(() => {
    const audio = (window as unknown as AudioTestWindow).__audioTest;
    audio?.setMuted(true);
    audio?.setPaused(true);
  });
  expect(await diagnostics(page)).toMatchObject({ muted: true, paused: true });

  await page.evaluate(() => {
    const audio = (window as unknown as AudioTestWindow).__audioTest;
    audio?.setMuted(false);
    audio?.setPaused(false);
    audio?.dispose();
    // All public operations are intentionally safe after disposal.
    audio?.playSfx('ui-confirm');
    audio?.playAmbience('night-tank');
    audio?.stopAmbience();
    audio?.setMuted(true);
    audio?.setGroupVolume('sfx', 0.5);
    audio?.setPaused(true);
  });

  await expect.poll(() => diagnostics(page)).toBeUndefined();
  expect(await page.evaluate(() => (window as unknown as AudioTestWindow).__audioTest?.getDiagnostics()))
    .toMatchObject({ unlocked: false, ambienceId: null, activeSources: 0 });
});
