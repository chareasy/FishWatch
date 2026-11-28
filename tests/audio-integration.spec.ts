import { expect, test } from '@playwright/test';
import type { AudioDiagnostics } from '../src/assets/GameAudio';

interface AudioWindow extends Window {
  __FISHWATCH_AUDIO_DIAGNOSTICS__?: AudioDiagnostics;
}

test('normal care actions unlock audio, start ambience and follow pause state', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.unlocked)).toBe(false);

  await page.locator('#feed-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.unlocked)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.ambienceId)).toBe('planted-tank');
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.loadedCount ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.failedCount)).toBe(0);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(155));
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.ambienceId)).toBe('night-tank');
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.dayNight.activeAmbience)).toBe('night-tank');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(145));
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.ambienceId)).toBe('planted-tank');
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.dayNight.activeAmbience)).toBe('planted-tank');
  expect(await page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.failedCount)).toBe(0);

  await page.locator('#photo-mode').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(true);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.paused)).toBe(true);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(false);

  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(true);
  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(false);
  expect(errors).toEqual([]);
});

test('mute button toggles sound without changing pause or ambience', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  const muteButton = page.locator('#mute-button');
  await expect(muteButton).toHaveAttribute('aria-label', '静音');
  await expect(page.locator('#sound-on-icon')).toBeVisible();
  await expect(page.locator('#sound-off-icon')).toBeHidden();

  await muteButton.click();
  await expect(muteButton).toHaveAttribute('aria-label', '取消静音');
  await expect(muteButton).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sound-on-icon')).toBeHidden();
  await expect(page.locator('#sound-off-icon')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__))
    .toMatchObject({ unlocked: true, muted: true, paused: false });

  await page.locator('#feed-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.ambienceId))
    .toBe('planted-tank');
  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__))
    .toMatchObject({ muted: true, paused: true });
  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__))
    .toMatchObject({ muted: true, paused: false });

  await muteButton.click();
  await expect(muteButton).toHaveAttribute('aria-label', '静音');
  await expect(muteButton).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#sound-on-icon')).toBeVisible();
  await expect(page.locator('#sound-off-icon')).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__))
    .toMatchObject({ muted: false, paused: false, ambienceId: 'planted-tank' });
  expect(errors).toEqual([]);
});
