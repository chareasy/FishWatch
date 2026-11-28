import { expect, test } from '@playwright/test';

async function openFreshGame(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready'));
}

test('schooling fish stay cohesive, separated and deterministic', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);

  const runSchooling = () => page.evaluate(async () => {
    const hooks = window.__THREE_GAME_TEST_HOOKS__;
    await hooks?.seed(4242);
    await hooks?.setState('gallery-60-full');
    await hooks?.advance(12);
    return window.__THREE_GAME_DIAGNOSTICS__?.fish.map((fish) => ({
      speciesId: fish.speciesId,
      position: fish.position,
      velocity: fish.velocity,
      resting: fish.resting,
    }));
  });

  const first = await runSchooling();
  expect(first).toHaveLength(8);
  for (const speciesId of ['zebra-danio', 'neon-tetra'] as const) {
    const school = first?.filter((fish) => fish.speciesId === speciesId) ?? [];
    expect(school.length).toBeGreaterThan(1);
    let minimumDistance = Number.POSITIVE_INFINITY;
    let totalDistance = 0;
    let pairs = 0;
    for (let firstIndex = 0; firstIndex < school.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < school.length; secondIndex += 1) {
        const a = school[firstIndex].position;
        const b = school[secondIndex].position;
        const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        minimumDistance = Math.min(minimumDistance, distance);
        totalDistance += distance;
        pairs += 1;
      }
    }
    expect(minimumDistance).toBeGreaterThan(0.3);
    expect(totalDistance / pairs).toBeLessThan(1.1);

    const meanVelocity = school.reduce((sum, fish) => ({
      x: sum.x + fish.velocity.x,
      y: sum.y + fish.velocity.y,
      z: sum.z + fish.velocity.z,
    }), { x: 0, y: 0, z: 0 });
    const meanSpeed = Math.hypot(meanVelocity.x, meanVelocity.y, meanVelocity.z);
    const alignment = school.reduce((sum, fish) => {
      const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
      return speed === 0 || meanSpeed === 0
        ? sum
        : sum + (fish.velocity.x * meanVelocity.x + fish.velocity.y * meanVelocity.y + fish.velocity.z * meanVelocity.z) / (speed * meanSpeed);
    }, 0) / school.length;
    expect(alignment).toBeGreaterThan(0.85);

    for (const fish of school) {
      expect(Math.abs(fish.position.x)).toBeLessThanOrEqual(3.8);
      expect(fish.position.y).toBeGreaterThanOrEqual(0.45);
      expect(fish.position.y).toBeLessThanOrEqual(3.65);
      expect(Math.abs(fish.position.z)).toBeLessThanOrEqual(1.6);
    }
  }

  const second = await runSchooling();
  expect(second).toEqual(first);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true));
  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-schooling`, { body: screenshot, contentType: 'image/png' });
  expect(errors).toEqual([]);
});

test('fish rest naturally, wake automatically and interrupt rest to feed', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('six-species'));

  const observed = await page.evaluate(async () => {
    const hooks = window.__THREE_GAME_TEST_HOOKS__;
    const seen = new Set<string>();
    let bottomRest: { id: string; y: number } | null = null;
    for (let step = 0; step < 35; step += 1) {
      await hooks?.advance(1);
      for (const fish of window.__THREE_GAME_DIAGNOSTICS__?.fish ?? []) {
        if (!fish.resting) continue;
        seen.add(fish.speciesId);
        if (fish.speciesId === 'peppered-corydoras' && fish.position.y < 0.7) {
          bottomRest = { id: fish.id, y: fish.position.y };
        }
      }
      if (seen.size === 6 && bottomRest) break;
    }
    return { seen: [...seen], bottomRest };
  });

  expect(observed.seen.sort()).toEqual([
    'guppy',
    'zebra-danio',
    'neon-tetra',
    'rummy-nose-tetra',
    'blue-eye-rasbora',
    'peppered-corydoras',
  ].sort());
  expect(observed.bottomRest).not.toBeNull();

  const restingFish = await page.evaluate(async () => {
    const hooks = window.__THREE_GAME_TEST_HOOKS__;
    for (let step = 0; step < 20; step += 1) {
      const fish = window.__THREE_GAME_DIAGNOSTICS__?.fish.find((candidate) => candidate.resting);
      if (fish) {
        await hooks?.advance(0.75);
        const settled = window.__THREE_GAME_DIAGNOSTICS__?.fish.find((candidate) => candidate.id === fish.id);
        return settled ? { id: settled.id, resting: settled.resting, speed: Math.hypot(settled.velocity.x, settled.velocity.y, settled.velocity.z) } : null;
      }
      await hooks?.advance(1);
    }
    return null;
  });
  expect(restingFish?.resting).toBe(true);
  expect(restingFish?.speed).toBeLessThan(0.2);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true));
  const screenshot = await page.screenshot({ fullPage: true });
  await testInfo.attach(`${testInfo.project.name}-resting`, { body: screenshot, contentType: 'image/png' });
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(false));

  if (!restingFish) return;
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(14));
  expect(await page.evaluate((id) => window.__THREE_GAME_DIAGNOSTICS__?.fish.find((fish) => fish.id === id)?.resting, restingFish.id)).toBe(false);

  const beforeFeeding = await page.evaluate(async () => {
    const hooks = window.__THREE_GAME_TEST_HOOKS__;
    for (let step = 0; step < 35; step += 1) {
      const resting = (window.__THREE_GAME_DIAGNOSTICS__?.fish ?? []).filter((fish) => fish.resting);
      if (resting.length > 0) return resting.map((fish) => fish.id);
      await hooks?.advance(1);
    }
    return [];
  });
  expect(beforeFeeding.length).toBeGreaterThan(0);
  await page.locator('#feed-button').click();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(0.05));
  const afterFeeding = await page.evaluate((ids) => ({
    foodCount: window.__THREE_GAME_DIAGNOSTICS__?.foodCount,
    stillResting: ids.filter((id) => window.__THREE_GAME_DIAGNOSTICS__?.fish.find((fish) => fish.id === id)?.resting),
  }), beforeFeeding);
  expect(afterFeeding.foodCount).toBe(5);
  expect(afterFeeding.stillResting).toEqual([]);
  expect(errors).toEqual([]);
});

test('feeding, water care, pause and growth form a working loop', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);

  await page.locator('#feed-button').click();
  let diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.foodCount).toBe(5);
  expect(diagnostics?.cooldowns.feed).toBeGreaterThan(0);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(12));
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(Math.min(...(diagnostics?.fish.map((fish) => fish.hunger) ?? [100]))).toBeLessThan(28);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(45));
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.foodCount).toBe(0);
  expect(diagnostics?.waterQuality).toBeLessThan(100);

  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setWaterQuality(40);
    window.__THREE_GAME_TEST_HOOKS__?.advance(15);
  });
  const poor = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(15));
  const stillPoor = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(stillPoor?.fish.map((fish) => fish.growth)).toEqual(poor?.fish.map((fish) => fish.growth));

  await page.locator('#change-water').click();
  const changed = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(changed?.waterQuality).toBeGreaterThan(64);
  await page.locator('#maintain-filter').click();
  const filtered = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(filtered?.waterQuality).toBeGreaterThan(changed?.waterQuality ?? 0);

  await page.locator('#pause-button').click();
  const pausedAt = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(10));
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.elapsed)).toBe(pausedAt);
  await page.locator('#pause-button').click();

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.setState('aquarium-ready'));
  for (const seconds of [180, 180, 70]) {
    await page.locator('#feed-button').click();
    await page.evaluate((value) => window.__THREE_GAME_TEST_HOOKS__?.advance(value), seconds);
  }
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.fish[0].stage).toBe('adult');
  expect(diagnostics?.fish[0].growth).toBe(1);
  expect(errors).toEqual([]);
});

test('decor can be placed, dragged, rotated, validated and removed', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);

  await page.locator('#decor-toggle').click();
  await expect(page.locator('#decor-panel')).toBeVisible();
  await page.locator('[data-decor-kind="plant"]').click();
  const placePoint = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0, 0.75));
  expect(placePoint).toBeDefined();
  if (!placePoint) return;
  await page.mouse.click(placePoint.x, placePoint.y);

  let diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor).toHaveLength(8);
  const placed = diagnostics?.decor.at(-1);
  expect(placed?.kind).toBe('plant');
  expect(placed?.x).toBeCloseTo(0, 4);
  expect(placed?.z).toBeCloseTo(0.75, 4);
  expect(diagnostics?.placement.selectedId).toBe(placed?.id);

  await page.locator('#rotate-decor').click();
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor.at(-1)?.rotation).toBeCloseTo(Math.PI / 4);

  const dragStart = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0, 0.75));
  const dragEnd = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0.85, 0.75));
  if (dragStart && dragEnd) {
    await page.mouse.move(dragStart.x, dragStart.y);
    await page.mouse.down();
    await page.mouse.move(dragEnd.x, dragEnd.y, { steps: 8 });
    await page.mouse.up();
  }
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor.at(-1)?.x).toBeCloseTo(0.85, 1);

  await page.locator('#remove-decor').click();
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor.length)).toBe(7);

  await page.locator('[data-decor-kind="rock"]').click();
  const occupiedPoint = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(-1.3, -0.3));
  if (occupiedPoint) await page.mouse.click(occupiedPoint.x, occupiedPoint.y);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor.length)).toBe(7);
  await expect(page.locator('#feedback-toast')).toContainText('占地冲突');

  await page.locator('#close-decor').click();
  await expect(page.locator('#decor-panel')).toBeHidden();
  expect(errors).toEqual([]);
});

test('keyboard-only decor placement, selection, movement, rotation and removal work', async ({ page }) => {
  await openFreshGame(page);
  await page.locator('#decor-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#decor-panel')).toBeVisible();
  await expect(page.locator('[data-decor-kind="rock"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#game-canvas')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');

  let diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor).toHaveLength(8);
  expect(diagnostics?.decor.at(-1)).toMatchObject({ kind: 'rock', rotation: 0 });
  expect(diagnostics?.decor.at(-1)?.x).toBeCloseTo(-0.92, 2);
  expect(diagnostics?.decor.at(-1)?.z).toBeCloseTo(0.855, 2);

  await page.locator('#decor-select').selectOption('rock-1');
  await expect(page.locator('#game-canvas')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor.find((decor) => decor.id === 'rock-1')?.x).toBeCloseTo(-1.15, 2);

  await page.locator('#rotate-decor').focus();
  await page.keyboard.press('Enter');
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor.find((decor) => decor.id === 'rock-1')?.rotation).toBeCloseTo(Math.PI / 4 + 0.2, 3);
  await page.locator('#remove-decor').focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor)).toHaveLength(7);
});

test('tank and fish management preserves independent aquariums across reloads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);

  await page.locator('#manage-tank').click();
  await expect(page.locator('#management-dialog')).toBeVisible();
  await expect(page.locator('#close-management')).toBeFocused();
  await page.locator('[data-tank-id="nano-20"]').click();
  let diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.tank).toMatchObject({ id: 'nano-20', capacityLiters: 20, maxFish: 3 });
  expect(diagnostics?.fishCount).toBe(0);
  expect(diagnostics?.decor).toHaveLength(0);
  expect(diagnostics?.renderedDecorIds).toEqual([]);
  await expect(page.locator('.empty-message').first()).toContainText('还没有鱼');

  await page.locator('.fish-option[data-species-id="neon-tetra"]').click();
  await page.locator('.fish-option[data-species-id="guppy"]').click();
  await page.locator('.fish-option[data-species-id="zebra-danio"]').click();
  await expect(page.locator('#tank-capacity')).toHaveText('3 / 3 条');
  await expect(page.locator('.fish-option[data-species-id="guppy"]')).toBeDisabled();
  await page.locator('[data-fish-id]').first().click();
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.fishCount).toBe(2);
  const remainingFishIds = diagnostics?.fish.map((fish) => fish.id);

  await page.locator('[data-tank-id="standard-30"]').click();
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.fishCount).toBe(3);
  expect(diagnostics?.decor).toHaveLength(7);
  await page.locator('#close-management').click();
  await expect(page.locator('#management-dialog')).toBeHidden();
  await expect(page.locator('#manage-tank')).toBeFocused();

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.tank.id)).toBe('standard-30');
  await page.locator('#manage-tank').click();
  await page.locator('[data-tank-id="nano-20"]').click();
  diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.fish.map((fish) => fish.id)).toEqual(remainingFishIds);
  await page.keyboard.press('Escape');
  await expect(page.locator('#management-dialog')).toBeHidden();
  expect(errors).toEqual([]);
});

test('runtime tank switching rebuilds the scene and decor bounds', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openFreshGame(page);
  const initialCamera = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.selectTank('nano-20'));
  const nanoCamera = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.camera.position);
  expect(nanoCamera).not.toEqual(initialCamera);
  await page.locator('#decor-toggle').click();
  await page.locator('[data-decor-kind="plant"]').click();
  const nanoPoint = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0, 0.75));
  expect(nanoPoint).toBeDefined();
  if (nanoPoint) await page.mouse.click(nanoPoint.x, nanoPoint.y);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor)).toHaveLength(1);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.selectTank('standard-30'));
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor)).toHaveLength(7);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.selectTank('gallery-60'));
  const emptyGallery = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(emptyGallery?.decor).toHaveLength(0);
  expect(emptyGallery?.renderedDecorIds).toEqual([]);
  await page.locator('#decor-toggle').click();
  await page.locator('[data-decor-kind="rock"]').click();
  const galleryPoint = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0, 0.75));
  expect(galleryPoint).toBeDefined();
  if (galleryPoint) await page.mouse.click(galleryPoint.x, galleryPoint.y);
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.decor)).toHaveLength(1);

  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.selectTank('nano-20'));
  const restoredNano = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(restoredNano?.decor).toHaveLength(1);
  expect(restoredNano?.decor[0].kind).toBe('plant');
  expect(restoredNano?.renderedDecorIds).toEqual(restoredNano?.decor.map((decor) => decor.id));
  expect(errors).toEqual([]);
});

test('legacy version 1 saves migrate without losing the 30L aquarium', async ({ page }) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem('fishwatch2-save-v1', JSON.stringify({
      version: 1,
      savedAt: now,
      activeTankId: 'standard-30',
      fish: ['guppy', 'zebra-danio', 'neon-tetra'].map((speciesId, index) => ({
        id: `fish-${index + 1}`, speciesId, ageSeconds: 60, growthSeconds: 30,
        health: 100, comfort: 100, hunger: 28,
      })),
      food: [],
      decor: [{ id: 'rock-1', kind: 'rock', x: -1.3, z: -0.3, rotation: 0.2 }],
      waterQuality: 88,
      elapsedSeconds: 60,
      feedCooldown: 0,
      filterCooldown: 0,
      waterChangeCooldown: 0,
    }));
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  const restored = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(restored?.fishCount).toBe(3);
  expect(restored?.decor).toHaveLength(1);
  expect(restored?.elapsed).toBeGreaterThanOrEqual(60);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.saveNow());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fishwatch2-save-v1') ?? '{}'));
  expect(saved.version).toBe(3);
  expect(Object.keys(saved.tanks)).toEqual(['nano-20', 'standard-30', 'gallery-60']);
  expect(saved.tanks['standard-30'].fish).toHaveLength(3);
  expect(saved.collection.discoveredSpecies).toHaveLength(3);
  expect(saved.collection.records).toHaveLength(3);
  expect(saved.tanks['standard-30'].fish[0]).toMatchObject({ name: '孔雀鱼 1', highestStage: 'juvenile' });
});

test('legacy version 2 saves migrate growth records and unlocks', async ({ page }) => {
  await page.addInitScript(() => {
    const emptyTank = () => ({
      fish: [], food: [], decor: [], waterQuality: 100, elapsedSeconds: 0,
      feedCooldown: 0, filterCooldown: 0, waterChangeCooldown: 0,
    });
    localStorage.setItem('fishwatch2-save-v1', JSON.stringify({
      version: 2,
      savedAt: Date.now(),
      activeTankId: 'standard-30',
      tanks: {
        'nano-20': emptyTank(),
        'standard-30': {
          ...emptyTank(),
          fish: [{
            id: 'fish-1', speciesId: 'guppy', ageSeconds: 500, growthSeconds: 420,
            health: 96, comfort: 91, hunger: 24,
          }],
        },
        'gallery-60': {
          ...emptyTank(),
          fish: [{
            id: 'fish-1', speciesId: 'zebra-danio', ageSeconds: 100, growthSeconds: 60,
            health: 100, comfort: 100, hunger: 30,
          }],
        },
      },
    }));
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  const restored = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(restored?.fish[0]).toMatchObject({ name: '孔雀鱼 1', stage: 'adult', growth: 1 });
  expect(restored?.collection).toMatchObject({
    recordCount: 2,
    unlockedDecor: expect.arrayContaining(['rock', 'plant', 'driftwood', 'stone-cave']),
  });
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.saveNow());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('fishwatch2-save-v1') ?? '{}'));
  expect(saved.version).toBe(3);
  expect(saved.collection.records[0]).toMatchObject({ name: '孔雀鱼 1', highestStage: 'adult' });
  expect(saved.collection.records[0].health).toBeGreaterThanOrEqual(96);
  expect(saved.collection.records[0].health).toBeLessThan(97);
  expect(saved.collection.records[0].comfort).toBeGreaterThan(91);
  expect(saved.collection.records[0].comfort).toBeLessThan(92);
  expect(saved.collection.events.filter((event: { type: string }) => event.type === 'growth')
    .map((event: { stage: string }) => event.stage)).toEqual(['subadult', 'adult']);
  const fishIds = Object.keys(saved.tanks).flatMap((tankId) =>
    saved.tanks[tankId].fish.map((fish: { id: string }) => fish.id),
  );
  expect(new Set(fishIds).size).toBe(fishIds.length);
  expect(new Set(saved.collection.records.map((record: { id: string }) => record.id)).size).toBe(2);
});

test('reload restores uneaten food and active cooldowns', async ({ page }) => {
  await openFreshGame(page);
  await page.locator('#feed-button').click();
  await page.locator('#maintain-filter').click();
  await page.locator('#change-water').click();
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.saveNow());
  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');

  const restored = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(restored?.foodCount).toBeGreaterThan(0);
  expect(restored?.cooldowns.feed).toBeGreaterThan(0);
  expect(restored?.cooldowns.filter).toBeGreaterThan(0);
  expect(restored?.cooldowns.waterChange).toBeGreaterThan(0);
});

test('storage failures are surfaced instead of showing a successful save', async ({ page }) => {
  await page.addInitScript(() => {
    const originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string): void {
      if (key === 'fishwatch2-save-v1') throw new DOMException('Storage unavailable', 'QuotaExceededError');
      originalSetItem.call(this, key, value);
    };
  });
  await page.goto('/');
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.saveNow());
  expect(await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.saveError)).toBe(true);
  await expect(page.locator('#save-status')).toContainText('存档失败');
});

test('a real touch places once and rejects a secondary pointer', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes('mobile'), 'touch gesture requires the mobile project');
  await openFreshGame(page);
  await page.locator('#decor-toggle').tap();
  await page.locator('[data-decor-kind="plant"]').tap();
  const point = await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.projectDecorPoint(0, 0.75));
  expect(point).toBeDefined();
  if (!point) return;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: point.x, y: point.y, id: 1 },
      { x: point.x + 30, y: point.y + 20, id: 2 },
    ],
  });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const diagnostics = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(diagnostics?.decor).toHaveLength(8);
});

test('autosave restores progress and caps offline simulation', async ({ page }) => {
  await openFreshGame(page);
  await page.evaluate(() => window.__THREE_GAME_TEST_HOOKS__?.advance(90));
  const before = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.saveNow();
    sessionStorage.setItem('fishwatch2-offline-test', 'active');
  });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('fishwatch2-offline-test') !== 'active') return;
    const raw = localStorage.getItem('fishwatch2-save-v1');
    if (!raw) throw new Error('Missing autosave');
    const save = JSON.parse(raw);
    save.savedAt = Date.now() - 60 * 60 * 1000;
    localStorage.setItem('fishwatch2-save-v1', JSON.stringify(save));
    sessionStorage.removeItem('fishwatch2-offline-test');
  });

  await page.reload();
  await expect(page.locator('#app')).toHaveAttribute('data-ready', 'true');
  const restored = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(restored?.offlineSeconds).toBe(1800);
  expect(restored?.elapsed).toBeGreaterThan((before?.elapsed ?? 0) + 600);
  expect(restored?.fish[0].growth).toBeGreaterThan(before?.fish[0].growth ?? 0);
  expect(restored?.savedAt).not.toBeNull();

  await page.locator('#reset-game').click();
  const reset = await page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__);
  expect(reset?.elapsed).toBeLessThan(1);
  expect(reset?.decor).toHaveLength(7);
  expect(reset?.fish.every((fish) => fish.growth < 0.01)).toBe(true);
});
