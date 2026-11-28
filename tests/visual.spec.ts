import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';

type CanvasSample = {
  ok: boolean;
  reason: string;
  variance?: number;
  colorBuckets?: number;
};

type StartupTrace = {
  loaderVisibleInitially: boolean;
  readyBeforeFirstFrame: boolean;
  frameWhenReady: number | null;
  loaderHiddenWhenReady: boolean | null;
  progressValues: number[];
};

async function sampleCanvas(page: import('@playwright/test').Page): Promise<CanvasSample> {
  const canvas = page.locator('#game-canvas');
  const box = await canvas.boundingBox();
  if (!box || box.width < 32 || box.height < 32) {
    return { ok: false, reason: 'canvas-too-small' };
  }

  const buffer = await canvas.screenshot();
  const png = PNG.sync.read(buffer);
  let min = 255;
  let max = 0;
  let alphaPixels = 0;
  const buckets = new Set<string>();
  const stride = Math.max(1, Math.floor((png.width * png.height) / 4096));

  for (let pixel = 0; pixel < png.width * png.height; pixel += stride) {
    const offset = pixel * 4;
    const r = png.data[offset];
    const g = png.data[offset + 1];
    const b = png.data[offset + 2];
    const a = png.data[offset + 3];
    min = Math.min(min, r, g, b);
    max = Math.max(max, r, g, b);
    if (a > 0) alphaPixels += 1;
    buckets.add(`${r >> 4},${g >> 4},${b >> 4},${a >> 6}`);
  }

  const variance = max - min;
  return {
    ok: alphaPixels > 256 && variance > 12 && buckets.size > 8,
    reason: 'sampled',
    variance,
    colorBuckets: buckets.size,
  };
}

test('renders and controls the aquarium skeleton', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto('/');
  await expect(page).toHaveTitle(/FishWatch2/);
  await expect(page.locator('#game-canvas')).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10);

  const initial = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(initial).toMatchObject({
    ready: true,
    paused: false,
    tank: { id: 'standard-30', capacityLiters: 30 },
    fishCount: 3,
  });
  expect(initial?.waterQuality).toBeGreaterThan(99);
  expect(initial?.renderer.calls).toBeGreaterThan(0);
  expect(initial?.renderer.triangles).toBeGreaterThan(0);

  const sample = await sampleCanvas(page);
  expect(sample, JSON.stringify(sample)).toMatchObject({ ok: true });

  const captureSeededState = () =>
    page.evaluate(async () => {
      const hooks = window.__THREE_GAME_TEST_HOOKS__;
      await hooks?.seed(4242);
      await hooks?.setState('aquarium-ready');
      await hooks?.setPausedForScreenshot(true);
      return window.__THREE_GAME_DIAGNOSTICS__;
    });
  const firstSeeded = await captureSeededState();
  const secondSeeded = await captureSeededState();
  expect(firstSeeded?.elapsed).toBe(0);
  expect(secondSeeded?.fish).toEqual(firstSeeded?.fish);
  expect(secondSeeded?.camera.position).toEqual(firstSeeded?.camera.position);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(false));

  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveAttribute('aria-pressed', 'true');
  const pausedAt = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed ?? 0);
  await page.waitForTimeout(300);
  const stillPausedAt = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed ?? 0);
  expect(Math.abs(stillPausedAt - pausedAt)).toBeLessThan(0.05);
  await page.locator('#pause-button').click();
  await expect(page.locator('#pause-button')).toHaveAttribute('aria-pressed', 'false');

  const canvasBox = await page.locator('#game-canvas').boundingBox();
  expect(canvasBox).not.toBeNull();
  if (canvasBox) {
    const startX = canvasBox.x + canvasBox.width * 0.48;
    const startY = canvasBox.y + canvasBox.height * 0.52;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 130, startY + 25, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  }

  const orbited = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
  expect(orbited).toBeDefined();
  if (initial && orbited) {
    const distance = Math.hypot(
      orbited.x - initial.camera.position.x,
      orbited.y - initial.camera.position.y,
      orbited.z - initial.camera.position.z,
    );
    expect(distance).toBeGreaterThan(0.2);
  }

  await page.keyboard.press('KeyR');
  await page.waitForTimeout(500);
  const reset = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
  if (initial && reset) {
    const distance = Math.hypot(
      reset.x - initial.camera.position.x,
      reset.y - initial.camera.position.y,
      reset.z - initial.camera.position.z,
    );
    expect(distance).toBeLessThan(0.08);
  }

  const originalViewport = page.viewportSize();
  if (originalViewport) {
    const rotatedViewport = originalViewport.width > originalViewport.height
      ? { width: 390, height: 664 }
      : { width: 1280, height: 720 };
    const beforeRotation = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
    await page.setViewportSize(rotatedViewport);
    await page.waitForTimeout(250);
    const afterRotation = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
    if (beforeRotation && afterRotation) {
      const distance = Math.hypot(
        afterRotation.x - beforeRotation.x,
        afterRotation.y - beforeRotation.y,
        afterRotation.z - beforeRotation.z,
      );
      expect(distance).toBeGreaterThan(0.5);
    }

    await page.setViewportSize(originalViewport);
    await page.waitForTimeout(250);
    const restoredViewport = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
    if (beforeRotation && restoredViewport) {
      const distance = Math.hypot(
        restoredViewport.x - beforeRotation.x,
        restoredViewport.y - beforeRotation.y,
        restoredViewport.z - beforeRotation.z,
      );
      expect(distance).toBeLessThan(0.08);
    }
  }

  await page.locator('#clean-view').click();
  await expect(page.locator('#app')).toHaveClass(/ui-hidden/);
  await expect(page.locator('#action-bar')).toHaveJSProperty('inert', true);
  await expect(page.locator('#restore-ui')).toBeVisible();
  await expect(page.locator('#restore-ui')).toBeFocused();
  await page.locator('#restore-ui').click();
  await expect(page.locator('#app')).not.toHaveClass(/ui-hidden/);
  await expect(page.locator('#clean-view')).toBeFocused();

  if (testInfo.project.name.includes('mobile')) {
    for (const button of await page.locator('.action-button').all()) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(testInfo.project.use.viewport?.width ?? 9999);
      }
    }
  }

  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-aquarium-skeleton`, {
    body: screenshot,
    contentType: 'image/png',
  });

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('loading screen is styled before the game module executes', async ({ page }) => {
  await page.route('**/src/main.ts*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#loading-state')).toBeVisible();
  await page.waitForFunction(() => {
    const loader = document.querySelector<HTMLElement>('#loading-state');
    return loader ? getComputedStyle(loader).position === 'absolute' : false;
  });

  const initialStyles = await page.evaluate(() => {
    const loader = document.querySelector<HTMLElement>('#loading-state')!;
    const mark = document.querySelector<HTMLElement>('.loading-mark')!;
    return {
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      loaderBackground: getComputedStyle(loader).backgroundColor,
      loaderDisplay: getComputedStyle(loader).display,
      markColor: getComputedStyle(mark).color,
      stylesheetLinks: [...document.querySelectorAll<HTMLLinkElement>('head link[rel="stylesheet"]')]
        .map((link) => link.getAttribute('href')),
    };
  });

  expect(initialStyles).toMatchObject({
    bodyBackground: 'rgb(16, 26, 25)',
    loaderBackground: 'rgb(16, 26, 25)',
    loaderDisplay: 'grid',
    markColor: 'rgb(169, 200, 161)',
  });
  expect(initialStyles.stylesheetLinks).toContain('/src/styles.css');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
});

test('loading progress advances before the cover disappears', async ({ page }) => {
  await page.addInitScript(() => {
    const trace: StartupTrace = {
      loaderVisibleInitially: false,
      readyBeforeFirstFrame: false,
      frameWhenReady: null,
      loaderHiddenWhenReady: null,
      progressValues: [],
    };
    (window as Window & { __FISHWATCH_STARTUP__?: StartupTrace }).__FISHWATCH_STARTUP__ = trace;
    document.addEventListener('DOMContentLoaded', () => {
      const app = document.querySelector<HTMLElement>('#app');
      const loader = document.querySelector<HTMLElement>('#loading-state');
      trace.loaderVisibleInitially = Boolean(loader && !loader.hidden);
      trace.readyBeforeFirstFrame = app?.dataset.ready === 'true';
      if (!app || !loader) return;
      const recordProgress = () => {
        const value = Number(loader.querySelector('#loading-progress')?.getAttribute('aria-valuenow'));
        if (Number.isFinite(value) && trace.progressValues.at(-1) !== value) trace.progressValues.push(value);
      };
      recordProgress();
      const observer = new MutationObserver(() => {
        recordProgress();
        if (app.dataset.ready !== 'true') return;
        trace.frameWhenReady = window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0;
        trace.loaderHiddenWhenReady = loader.hidden === true;
        observer.disconnect();
      });
      observer.observe(app, { attributes: true, attributeFilter: ['data-ready'] });
      observer.observe(loader, { attributes: true, subtree: true, attributeFilter: ['aria-valuenow'] });
    }, { once: true });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const progress = page.locator('#loading-progress');
  await expect(progress).toHaveAttribute('role', 'progressbar');
  await expect(progress).toHaveAttribute('aria-label', '水景加载进度');
  await expect(progress).toHaveAttribute('aria-valuemin', '0');
  await expect(progress).toHaveAttribute('aria-valuemax', '100');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#loading-state')).toBeHidden();
  await expect(progress).toHaveAttribute('aria-valuenow', '100');
  const trace = await page.evaluate(() =>
    (window as Window & { __FISHWATCH_STARTUP__?: StartupTrace }).__FISHWATCH_STARTUP__,
  );
  expect(trace).toMatchObject({
    loaderVisibleInitially: true,
    readyBeforeFirstFrame: false,
    loaderHiddenWhenReady: true,
  });
  expect(trace?.frameWhenReady).toBeGreaterThanOrEqual(2);
  expect(trace?.progressValues.length).toBeGreaterThan(2);
  expect(trace?.progressValues[0]).toBeLessThan(100);
  expect(trace?.progressValues).toEqual([...(trace?.progressValues ?? [])].sort((a, b) => a - b));
  expect(trace?.progressValues.at(-1)).toBe(100);
});

test('small portrait and landscape controls stay reachable without clipped text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  const decorToggle = page.locator('#decor-toggle');
  const narrowFit = await decorToggle.evaluate((button) => ({
    clientWidth: button.clientWidth,
    scrollWidth: button.scrollWidth,
  }));
  expect(narrowFit.scrollWidth).toBeLessThanOrEqual(narrowFit.clientWidth);

  const narrowActionBar = await page.locator('#action-bar').boundingBox();
  const narrowMuteButton = await page.locator('#mute-button').boundingBox();
  expect(narrowActionBar).not.toBeNull();
  expect(narrowMuteButton).not.toBeNull();
  if (narrowActionBar && narrowMuteButton) {
    expect(narrowActionBar.x).toBeGreaterThanOrEqual(0);
    expect(narrowActionBar.x + narrowActionBar.width).toBeLessThanOrEqual(320);
    expect(narrowMuteButton.width).toBeGreaterThanOrEqual(44);
    expect(narrowMuteButton.height).toBeGreaterThanOrEqual(44);
    expect(narrowMuteButton.x).toBeGreaterThanOrEqual(narrowActionBar.x);
    expect(narrowMuteButton.x + narrowMuteButton.width).toBeLessThanOrEqual(narrowActionBar.x + narrowActionBar.width);
  }

  await page.setViewportSize({ width: 844, height: 390 });
  const resetButton = page.locator('#reset-game');
  await resetButton.scrollIntoViewIfNeeded();
  const box = await resetButton.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(390);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
});

test('management dialog stays readable and touch-sized across viewports', async ({ page }, testInfo) => {
  const viewports = [
    { width: 320, height: 568 },
    { width: 390, height: 664 },
    { width: 844, height: 390 },
    { width: 1280, height: 720 },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
    await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready'));
    await page.locator('#manage-tank').click();
    await page.locator('[data-tank-id="nano-20"]').click();
    for (const speciesId of ['guppy', 'zebra-danio', 'neon-tetra']) {
      await page.locator(`.fish-option[data-species-id="${speciesId}"]`).click();
    }

    const dialog = page.locator('#management-dialog');
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    if (bounds) {
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    }
    const fit = await dialog.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);

    for (const button of await dialog.locator('button:visible').all()) {
      const buttonBounds = await button.boundingBox();
      expect(buttonBounds).not.toBeNull();
      if (buttonBounds) {
        expect(buttonBounds.width).toBeGreaterThanOrEqual(44);
        expect(buttonBounds.height).toBeGreaterThanOrEqual(44);
      }
      const buttonFit = await button.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
      }));
      expect(buttonFit.scrollWidth).toBeLessThanOrEqual(buttonFit.clientWidth + 1);
    }

    for (const speciesId of ['guppy', 'zebra-danio', 'neon-tetra']) {
      const card = dialog.locator(`[data-species-id="${speciesId}"]`);
      const name = card.locator('strong');
      const detail = card.locator('small');
      const action = card.locator('.fish-option-action');
      const narrowLayout = await card.evaluate(() =>
        window.matchMedia('(max-width: 760px), (pointer: coarse)').matches,
      );
      await expect(name).toBeVisible();
      await expect(detail).toBeVisible();
      await expect(action).toHaveText('缸内已满');
      const nameBox = await name.boundingBox();
      const actionBox = await action.boundingBox();
      expect(nameBox).not.toBeNull();
      expect(actionBox).not.toBeNull();
      if (nameBox && actionBox) {
        if (narrowLayout) {
          expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(actionBox.x + 1);
        } else {
          expect(actionBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
        }
      }
    }

    const removeButton = dialog.locator('[data-fish-id]').last();
    await removeButton.scrollIntoViewIfNeeded();
    await expect(removeButton).toBeInViewport();
    const screenshot = await page.screenshot({ fullPage: true });
    await testInfo.attach(`management-${viewport.width}x${viewport.height}`, {
      body: screenshot,
      contentType: 'image/png',
    });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#manage-tank')).toBeFocused();
  }
});

test('six-species collection exposes records, events and decor unlocks', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('adult-milestones'));
  await page.locator('#open-collection').click();
  const dialog = page.locator('#collection-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#close-collection')).toBeFocused();
  await expect(page.locator('#collection-summary')).toContainText('已发现 8 / 8 种鱼');
  await expect(dialog.locator('.species-card')).toHaveCount(8);
  await expect(dialog.locator('.species-card.undiscovered')).toHaveCount(0);
  await expect(dialog.locator('.species-record')).toHaveCount(11);

  await page.locator('#species-tab').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#events-tab')).toBeFocused();
  await expect(page.locator('#events-tab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#event-list')).toContainText('沉木');
  await expect(page.locator('#event-list')).toContainText('石洞');
  await expect(page.locator('#event-list')).toContainText('水榕');
  await expect(page.locator('#event-list')).toContainText('成鱼');

  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-collection-events`, { body: screenshot, contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#open-collection')).toBeFocused();

  await page.locator('#decor-toggle').click();
  for (const kind of ['rock', 'driftwood', 'plant', 'stone-cave', 'anubias']) {
    await expect(page.locator(`[data-decor-kind="${kind}"]`)).toBeEnabled();
  }
  expect(errors).toEqual([]);
});

test('photo mode captures, persists and removes an aquarium photo', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready'));
  await page.locator('#photo-mode').click();
  await expect(page.locator('#photo-controls')).toBeVisible();
  await expect(page.locator('#capture-photo')).toBeFocused();
  const before = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed ?? 0);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed)).toBe(before);

  await page.locator('#capture-photo').click();
  const dialog = page.locator('#collection-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#photos-tab')).toHaveAttribute('aria-selected', 'true');
  const photo = dialog.locator('.photo-card img');
  await expect(photo).toBeVisible();
  await expect.poll(async () => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const removePhoto = dialog.locator('[data-remove-photo]').first();
  await removePhoto.focus();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(10));
  await expect(removePhoto).toBeFocused();
  const image = await photo.getAttribute('src');
  expect(image?.startsWith('data:image/jpeg;base64,')).toBe(true);
  expect(image?.length).toBeLessThanOrEqual(260_000);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.collection.photoCount)).toBe(1);

  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-photo-collection`, { body: screenshot, contentType: 'image/png' });
  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.locator('#open-collection').click();
  await page.locator('#photos-tab').click();
  await expect(dialog.locator('.photo-card img')).toBeVisible();
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.collection.photoCount)).toBe(1);
  await dialog.locator('[data-remove-photo]').click();
  await expect(dialog.locator('.collection-empty')).toContainText('把喜欢的水景留在这里');
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.collection.photoCount)).toBe(0);
  expect(errors).toEqual([]);
});

test('cancelled photo capture does not save or open collection after a tank switch', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready'));
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    const callbacks: Array<() => void> = [];
    Object.assign(window, { __pendingPhotoCaptures: callbacks });
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      callbacks.push(() => original.call(this, callback, type, quality));
    };
  });
  await page.locator('#photo-mode').click();
  await page.locator('#capture-photo').click();
  await expect.poll(async () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.capturing)).toBe(true);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.selectTank('gallery-60'));
  await page.evaluate(() => {
    const target = window as unknown as { __pendingPhotoCaptures: Array<() => void> };
    target.__pendingPhotoCaptures[0]?.();
  });

  await expect.poll(async () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.capturing)).toBe(false);
  const diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.collection.photoCount).toBe(0);
  expect(diagnostics?.collectionOpen).toBe(false);
  expect(diagnostics?.photoMode).toBe(false);
  expect(diagnostics?.tank.id).toBe('gallery-60');
});

test('collection dialog stays within compact portrait and landscape viewports', async ({ page }, testInfo) => {
  for (const viewport of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
    await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('six-species'));
    await page.locator('#open-collection').click();
    const dialog = page.locator('#collection-dialog');
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    if (bounds) {
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.y).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
    }
    const fit = await dialog.evaluate((element) => ({ clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }));
    expect(fit.scrollWidth).toBeLessThanOrEqual(fit.clientWidth);
    for (const button of await dialog.locator('button:visible').all()) {
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.locator('#photos-tab').click();
    await expect(dialog.locator('.collection-empty')).toBeVisible();
    if (viewport.height < 500) {
      const screenshot = await page.screenshot({ fullPage: true });
      await testInfo.attach(`${testInfo.project.name}-collection-${viewport.width}x${viewport.height}`, {
        body: screenshot, contentType: 'image/png',
      });
    }
    await page.locator('[data-enter-photo]').click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('#photo-controls')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#photo-controls')).toBeHidden();
    await expect(page.locator('#photo-mode')).toBeFocused();
  }
});

test('respects the system reduced-motion preference', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 10);
  await expect
    .poll(async () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.reducedMotion))
    .toBe(true);

  const before = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.position));
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.position));
  expect(after).toEqual(before);

  const hungerBefore = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish[0].hunger ?? 100);
  await page.locator('#feed-button').click();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(0.1));
  const fed = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(fed?.foodCount).toBeLessThan(5);
  expect(Math.min(...(fed?.fish.map((fish) => fish.hunger) ?? [100]))).toBeLessThan(hungerBefore);
  expect(fed?.fish.map((fish) => fish.position)).toEqual(before);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect
    .poll(async () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.reducedMotion))
    .toBe(false);
  await expect
    .poll(async () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.position)))
    .not.toEqual(before);
});
