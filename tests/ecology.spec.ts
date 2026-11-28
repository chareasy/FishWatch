import { expect, test } from '@playwright/test';
import { getDayNightState } from '../src/game/DayNightCycle';

async function openFreshGame(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(async () => {
    await window.__THREE_GAME_TEST_HOOKS__?.seed(8181);
    await window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready');
  });
}

function speedOf(fish: { velocity: { x: number; y: number; z: number } }): number {
  return Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
}

test('day/night clock is deterministic and repeats every five minutes', () => {
  const day = getDayNightState(0);
  expect(day).toMatchObject({ clock: '08:00', phase: 'day', daylight: 1, ambience: 'planted-tank' });
  expect(getDayNightState(105).phase).toBe('day');
  expect(getDayNightState(135).phase).toBe('dusk');
  expect(getDayNightState(155).phase).toBe('night');
  expect(getDayNightState(265).phase).toBe('dawn');
  expect(getDayNightState(300)).toEqual(day);
  expect(getDayNightState(155).daylight).toBeLessThan(day.daylight);
  expect(getDayNightState(155).ambience).toBe('night-tank');
  for (let seconds = 0; seconds <= 300; seconds += 1) {
    const state = getDayNightState(seconds);
    expect(state.phase === 'night').toBe(state.ambience === 'night-tank');
  }
});

test('day/night changes lighting and HUD smoothly across all phases', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);

  const initial = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(initial?.dayNight).toMatchObject({ clock: '08:00', phase: 'day', daylight: 1 });
  await expect(page.locator('#day-phase')).toHaveText('白天');
  await expect(page.locator('#day-clock')).toHaveText('08:00');
  await expect(page.locator('#behavior-status')).toBeVisible();

  const phases = [
    { advance: 135, phase: 'dusk', label: '黄昏' },
    { advance: 20, phase: 'night', label: '夜晚' },
    { advance: 110, phase: 'dawn', label: '晨光' },
    { advance: 35, phase: 'day', label: '白天' },
  ] as const;
  const captures: Array<{ phase: string; daylight: number; lighting: { keyIntensity: number; hemisphereIntensity: number; exposure: number } }> = [];
  for (const expected of phases) {
    await page.evaluate((seconds) => window.__THREE_GAME_TEST_HOOKS__?.advance(seconds), expected.advance);
    await expect(page.locator('#day-phase')).toHaveText(expected.label);
    await expect(page.locator('#app')).toHaveAttribute('data-day-phase', expected.phase);
    const diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
    expect(diagnostics?.dayNight.phase).toBe(expected.phase);
    expect(diagnostics?.dayNight.clock).toMatch(/^\d{2}:\d{2}$/);
    if (diagnostics) {
      captures.push({
        phase: diagnostics.dayNight.phase,
        daylight: diagnostics.dayNight.daylight,
        lighting: diagnostics.lighting,
      });
    }
    await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true));
    const screenshot = await page.screenshot({ fullPage: true });
    await testInfo.attach(`${testInfo.project.name}-${expected.phase}`, { body: screenshot, contentType: 'image/png' });
    await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(false));
  }

  const day = captures.find((capture) => capture.phase === 'day')!;
  const night = captures.find((capture) => capture.phase === 'night')!;
  expect(night.daylight).toBeLessThan(day.daylight);
  expect(night.lighting.keyIntensity).toBeLessThan(day.lighting.keyIntensity);
  expect(night.lighting.hemisphereIntensity).toBeLessThan(day.lighting.hemisphereIntensity);
  expect(night.lighting.exposure).toBeLessThan(day.lighting.exposure);
  expect(captures.at(-1)?.daylight).toBeCloseTo(day.daylight, 5);
  expect(captures.at(-1)?.lighting.keyIntensity).toBeCloseTo(initial?.lighting.keyIntensity ?? 0, 5);
  expect(errors).toEqual([]);
});

test('feeding excites fish, increases pursuit speed and recovers after eating', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(3));
  const before = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish ?? []);
  const baselineSpeed = before.reduce((sum, fish) => sum + speedOf(fish), 0) / before.length;

  await page.locator('#feed-button').click();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(0.5));
  const excited = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  const excitedFish = excited?.fish ?? [];
  const peakIntensity = Math.max(...excitedFish.map((fish) => fish.feedingIntensity));
  const excitedSpeed = excitedFish.reduce((sum, fish) => sum + speedOf(fish), 0) / excitedFish.length;
  expect(excited?.foodCount).toBeGreaterThan(0);
  expect(excited?.foodCount).toBeLessThanOrEqual(5);
  expect(excitedFish.filter((fish) => fish.feeding).length).toBeGreaterThan(0);
  expect(peakIntensity).toBeGreaterThanOrEqual(0.9);
  expect(excitedSpeed).toBeGreaterThan(baselineSpeed * 1.15);
  await expect(page.locator('#behavior-status')).toContainText('摄食反应');
  await page.locator('#pause-button').click();
  await expect(page.locator('#behavior-status')).toHaveText('游动已暂停');
  await page.locator('#pause-button').click();

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true));
  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-feeding-response`, { body: screenshot, contentType: 'image/png' });
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(false));

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(12));
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.foodCount)).toBe(0);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(8));
  const recovered = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish ?? []);
  expect(Math.max(...recovered.map((fish) => fish.feedingIntensity))).toBeLessThan(peakIntensity * 0.4);
  await expect(page.locator('#behavior-status')).toContainText('自然巡游与休息');

  await page.locator('#feed-button').click();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(0.5));
  expect(Math.max(...(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.feedingIntensity) ?? [0])))).toBeGreaterThan(0.5);
  const reducedMotion = await page.evaluate(() => {
    const hooks = window.__THREE_GAME_TEST_HOOKS__;
    hooks?.setReducedMotion(true);
    const disabled = window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.feedingIntensity);
    hooks?.advance(1);
    hooks?.setReducedMotion(false);
    return {
      disabled,
      afterAdvance: window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.feedingIntensity),
      restored: window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => fish.feedingIntensity),
    };
  });
  expect(reducedMotion.disabled?.every((value) => value === 0)).toBe(true);
  expect(reducedMotion.afterAdvance?.every((value) => value === 0)).toBe(true);
  expect(reducedMotion.restored?.every((value) => value === 0)).toBe(true);
  expect(errors).toEqual([]);
});
