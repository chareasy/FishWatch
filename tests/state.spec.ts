import { expect, test } from '@playwright/test';
import { INITIAL_DECOR, FISH_SPECIES, MAX_PHOTOS } from '../src/game/config';
import { GameState, growthScaleFor } from '../src/game/GameState';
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

test('offline growth stops at the hunger threshold during simulation', () => {
  const state = new GameState();
  state.selectTank('nano-20');
  state.addFish('guppy');
  const save = state.serialize(Date.now());
  save.tanks['nano-20'].fish[0].hunger = 70;
  const restored = new GameState(save);

  restored.applyOfflineProgress(1800);
  restored.selectTank('nano-20');
  const fish = restored.getSnapshot().fish[0];
  expect(fish.hunger).toBe(100);
  expect(fish.growthSeconds).toBeGreaterThanOrEqual(68);
  expect(fish.growthSeconds).toBeLessThanOrEqual(69);
  expect(fish.highestStage).toBe('juvenile');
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

test('growth stages, scale and decor unlocks advance exactly once', () => {
  const state = new GameState();
  state.selectTank('gallery-60');
  state.addFish('guppy');
  const duration = FISH_SPECIES.guppy.growthSeconds;
  const juvenileScale = growthScaleFor(state.getSnapshot().fish[0]);

  state.advance(duration * 0.349);
  expect(state.getSnapshot().fish[0].highestStage).toBe('juvenile');
  state.advance(duration * 0.001);
  expect(state.getSnapshot().fish[0].highestStage).toBe('subadult');
  expect(state.isDecorUnlocked('driftwood')).toBe(true);
  expect(state.isDecorUnlocked('stone-cave')).toBe(false);
  expect(growthScaleFor(state.getSnapshot().fish[0])).toBeGreaterThan(juvenileScale);
  const eventCount = state.getSnapshot().collection.events.length;

  state.advance(10);
  expect(state.getSnapshot().collection.events).toHaveLength(eventCount);
  state.advance(duration - state.getSnapshot().fish[0].growthSeconds);
  expect(state.getSnapshot().fish[0].highestStage).toBe('adult');
  expect(growthScaleFor(state.getSnapshot().fish[0])).toBe(FISH_SPECIES.guppy.adultScale);
  expect(state.isDecorUnlocked('stone-cave')).toBe(true);
  expect(state.getSnapshot().collection.events.filter((event) => event.type === 'growth')).toHaveLength(2);
  expect(state.getSnapshot().collection.events.filter((event) => event.type === 'unlock')).toHaveLength(2);
});

test('one large growth step records crossed milestones without duplicates', () => {
  const state = new GameState();
  state.selectTank('nano-20');
  state.addFish('peppered-corydoras');
  state.advance(660);
  const collection = state.getSnapshot().collection;

  expect(collection.events.filter((event) => event.type === 'growth').map((event) => event.stage))
    .toEqual(['subadult', 'adult']);
  expect(collection.records.find((record) => record.speciesId === 'peppered-corydoras')?.highestStage).toBe('adult');
  expect(collection.unlockedDecor).toEqual(expect.arrayContaining(['rock', 'plant', 'driftwood', 'stone-cave']));
  const eventIds = collection.events.map((event) => event.id);
  state.advance(660);
  expect(state.getSnapshot().collection.events.map((event) => event.id)).toEqual(eventIds);
});

test('six species unlock anubias and removed fish retain their records', () => {
  const state = new GameState();
  state.selectTank('gallery-60');
  for (const speciesId of Object.keys(FISH_SPECIES) as Array<keyof typeof FISH_SPECIES>) {
    expect(state.addFish(speciesId).ok).toBe(true);
  }
  expect(state.getSnapshot().collection.discoveredSpecies).toHaveLength(6);
  expect(state.isDecorUnlocked('anubias')).toBe(true);

  const fish = state.getSnapshot().fish[0];
  state.advance(30);
  expect(state.removeFish(fish.id).ok).toBe(true);
  const record = state.getSnapshot().collection.records.find((candidate) => candidate.id === fish.id);
  expect(record).toMatchObject({ removed: true, ageSeconds: 30, health: fish.health, comfort: fish.comfort });
  const restored = new GameState(state.serialize(Date.now()));
  expect(restored.getSnapshot().collection.records.find((candidate) => candidate.id === fish.id)?.removed).toBe(true);
});

test('existing locked decor remains movable and rotatable', () => {
  const original = new GameState();
  original.selectTank('gallery-60');
  const save = original.serialize(Date.now());
  save.collection.unlockedDecor = ['rock', 'plant'];
  save.tanks['gallery-60'].decor.push({
    id: 'decor-5000', kind: 'stone-cave', x: 0, z: 0.8, rotation: 0,
  });
  const restored = new GameState(save);

  expect(restored.addDecor('stone-cave', -2, 0.8)).toEqual({ ok: false, reason: 'locked' });
  expect(restored.rotateDecor('decor-5000').ok).toBe(true);
  expect(restored.moveDecor('decor-5000', 0.2, 0.8).ok).toBe(true);
  expect(restored.getSnapshot().decor.at(-1)).toMatchObject({ rotation: Math.PI / 4, x: 0.2 });
});

test('fish ids stay unique across tanks and after restoring a save', () => {
  const state = new GameState();
  state.addFish('guppy');
  state.selectTank('gallery-60');
  state.addFish('guppy');
  const fishIds = Object.values(state.serialize(Date.now()).tanks)
    .flatMap((tank) => tank.fish.map((fish) => fish.id));
  expect(new Set(fishIds).size).toBe(fishIds.length);

  const restored = new GameState(state.serialize(Date.now()));
  restored.selectTank('nano-20');
  restored.addFish('neon-tetra');
  const allIds = Object.values(restored.serialize(Date.now()).tanks)
    .flatMap((tank) => tank.fish.map((fish) => fish.id));
  expect(new Set(allIds).size).toBe(allIds.length);
  expect(restored.getSnapshot().collection.records).toHaveLength(6);
});

test('photo collection is bounded and persists after reload', () => {
  const state = new GameState();
  for (let index = 0; index < MAX_PHOTOS + 3; index += 1) {
    expect(state.addPhoto(`data:image/jpeg;base64,${'A'.repeat(index + 1)}`)).not.toBeNull();
  }
  const photos = state.getSnapshot().collection.photos;
  expect(photos).toHaveLength(MAX_PHOTOS);
  expect(photos[0].id).toBe('photo-7');
  expect(photos[0].name).toBe('水景 07');
  expect(state.addPhoto('data:image/png;base64,AAAA')).toBeNull();
  expect(state.addPhoto(`data:image/jpeg;base64,${'A'.repeat(300_000)}`)).toBeNull();

  const restored = new GameState(state.serialize(Date.now()));
  expect(restored.getSnapshot().collection.photos).toEqual(photos);
  const firstId = photos[0].id;
  expect(restored.removePhoto(firstId)).toBe(true);
  expect(restored.getSnapshot().collection.photos).toHaveLength(MAX_PHOTOS - 1);
});
