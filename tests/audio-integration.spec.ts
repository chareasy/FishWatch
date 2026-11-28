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

  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(true);
  await page.locator('#pause-button').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as AudioWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__?.paused)).toBe(false);
  expect(errors).toEqual([]);
});
