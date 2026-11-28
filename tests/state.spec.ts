import { expect, test } from '@playwright/test';
import { INITIAL_DECOR } from '../src/game/config';
import { GameState } from '../src/game/GameState';
import { createSeededRandom } from '../src/utils/random';

test('initial decor has valid bounds and spacing', () => {
  const state = new GameState();
  for (const decor of INITIAL_DECOR) {
    expect(state.placementIssue(decor.kind, decor.x, decor.z, decor.rotation, decor.id), decor.id).toBeNull();
  }
});

test('restored ids above 1000 do not collide with new food or decor', () => {
  const original = new GameState();
  original.feed(createSeededRandom(1));
  const save = original.serialize(Date.now());
  save.fish = save.fish.map((fish, index) => ({ ...fish, id: `fish-${2000 + index}` }));
  save.food = save.food.map((food, index) => ({ ...food, id: `food-${3000 + index}` }));
  save.decor = save.decor.map((decor, index) => ({ ...decor, id: `decor-${4000 + index}` }));

  const restored = new GameState(save);
  restored.advance(5);
  restored.feed(createSeededRandom(2));
  expect(restored.addDecor('plant', 0, 0.75).ok).toBe(true);
  const snapshot = restored.getSnapshot();
  const ids = [...snapshot.fish, ...snapshot.food, ...snapshot.decor].map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(Number(snapshot.food.at(-1)?.id.match(/(\d+)$/)?.[1])).toBeGreaterThan(4006);
  expect(Number(snapshot.decor.at(-1)?.id.match(/(\d+)$/)?.[1])).toBeGreaterThan(4006);
});

test('offline progress settles leftover food and preserves action cooldowns', () => {
  const original = new GameState();
  original.feed(createSeededRandom(3));
  original.maintainFilter();
  original.changeWater();
  const restored = new GameState(original.serialize(Date.now()));
  expect(restored.getSnapshot()).toMatchObject({
    feedCooldown: 5,
    filterCooldown: 45,
    waterChangeCooldown: 75,
  });
  restored.applyOfflineProgress(3600);

  const snapshot = restored.getSnapshot();
  expect(snapshot.offlineSeconds).toBe(1800);
  expect(snapshot.food).toHaveLength(0);
  expect(snapshot.waterQuality).toBeLessThan(100);
  expect(snapshot.filterCooldown).toBe(0);
  expect(snapshot.waterChangeCooldown).toBe(0);
  expect(snapshot.feedCooldown).toBe(0);
});
