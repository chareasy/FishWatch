import { expect, test } from '@playwright/test';
import { INITIAL_DECOR } from '../src/game/config';
import { GameState } from '../src/game/GameState';
import { createSeededRandom } from '../src/utils/random';

test('tanks keep independent fish, decor, water and growth', () => {
  const state = new GameState();
  expect(state.selectTank('nano-20')).toBe(true);
  expect(state.getSnapshot().fish).toHaveLength(0);
  expect(state.addFish('neon-tetra').ok).toBe(true);
  expect(state.addFish('guppy').ok).toBe(true);
  expect(state.addFish('zebra-danio').ok).toBe(true);
  expect(state.addFish('guppy')).toEqual({ ok: false, reason: 'capacity' });
  expect(state.addDecor('plant', 0, 0.5).ok).toBe(true);
  state.setWaterQuality(63);
  state.advance(20);

  const nano = state.getSnapshot();
  expect(nano.fish).toHaveLength(3);
  expect(nano.decor).toHaveLength(1);
  expect(nano.fish[0].growthSeconds).toBeCloseTo(20);
  expect(state.selectTank('standard-30')).toBe(true);
  const standard = state.getSnapshot();
  expect(standard.fish).toHaveLength(3);
  expect(standard.decor).toHaveLength(7);
  expect(standard.waterQuality).toBe(100);
  expect(standard.elapsedSeconds).toBe(0);

  const restored = new GameState(state.serialize(Date.now()));
  expect(restored.getSnapshot().activeTankId).toBe('standard-30');
  restored.selectTank('nano-20');
  expect(restored.getSnapshot().fish).toEqual(nano.fish);
  expect(restored.getSnapshot().decor).toEqual(nano.decor);
  expect(restored.getSnapshot().waterQuality).toBe(nano.waterQuality);
  expect(restored.removeFish(nano.fish[0].id).ok).toBe(true);
  expect(restored.getSnapshot().fish).toHaveLength(2);
});

test('offline progress advances every tank without mixing their state', () => {
  const state = new GameState();
  state.selectTank('gallery-60');
  state.addFish('guppy');
  state.setWaterQuality(80);
  state.advance(30);
  state.selectTank('standard-30');
  state.advance(10);
  const restored = new GameState(state.serialize(Date.now()));

  restored.applyOfflineProgress(3600);
  expect(restored.getSnapshot().offlineSeconds).toBe(1800);
  expect(restored.getSnapshot().elapsedSeconds).toBeCloseTo(640);
  restored.selectTank('gallery-60');
  expect(restored.getSnapshot().elapsedSeconds).toBeCloseTo(660);
  expect(restored.getSnapshot().fish).toHaveLength(1);
  expect(restored.getSnapshot().waterQuality).toBeLessThan(80);
});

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
  const tank = save.tanks['standard-30'];
  tank.fish = tank.fish.map((fish, index) => ({ ...fish, id: `fish-${2000 + index}` }));
  tank.food = tank.food.map((food, index) => ({ ...food, id: `food-${3000 + index}` }));
  tank.decor = tank.decor.map((decor, index) => ({ ...decor, id: `decor-${4000 + index}` }));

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
