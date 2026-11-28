import { DECOR_DEFINITIONS, FISH_SPECIES, INITIAL_DECOR_KINDS, INITIAL_SUBSTRATE, MAX_PHOTO_IMAGE_LENGTH, MAX_PHOTOS, SUBSTRATE_DEFINITIONS, TANKS, TANK_DECOR_LIMITS } from './config';
import type { DecorKind, FishSpeciesId, SubstrateKind, TankId } from './config';
import type {
  AquariumPhoto,
  CareStats,
  CollectionEvent,
  CollectionState,
  DecorPlacementState,
  FishRecord,
  FishState,
  FoodPelletState,
  GrowthStage,
  ObservationRecord,
  SavedLayout,
  SaveData,
  TankSaveData,
} from './types';

const SAVE_KEY = 'fishwatch2-save-v1';
const TANK_IDS = Object.keys(TANKS) as TankId[];
const STAGES: GrowthStage[] = ['juvenile', 'subadult', 'adult'];
const LEGACY_DECOR_KINDS: DecorKind[] = ['rock', 'driftwood', 'plant'];

interface LegacyFishState {
  id: string;
  speciesId: FishSpeciesId;
  ageSeconds: number;
  growthSeconds: number;
  health: number;
  comfort: number;
  hunger: number;
}

interface LegacyTankSaveData {
  fish: LegacyFishState[];
  food: FoodPelletState[];
  decor: DecorPlacementState[];
  substrate?: SubstrateKind;
  waterQuality: number;
  elapsedSeconds: number;
  feedCooldown: number;
  filterCooldown: number;
  waterChangeCooldown: number;
}

interface LegacySaveData extends LegacyTankSaveData {
  version: 1;
  savedAt: number;
  activeTankId: TankId;
}

interface LegacyV2SaveData {
  version: 2;
  savedAt: number;
  activeTankId: TankId;
  tanks: Record<TankId, LegacyTankSaveData>;
}

export class SaveSystem {
  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (isSaveData(parsed)) return parsed;
      if (isLegacyV2SaveData(parsed)) return migrateV2Save(parsed);
      return isLegacySaveData(parsed) ? migrateV2Save(migrateLegacySave(parsed)) : null;
    } catch {
      return null;
    }
  }

  save(data: SaveData): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      return;
    }
  }
}

function emptyTank(): LegacyTankSaveData {
  return {
    fish: [], food: [], decor: [], substrate: INITIAL_SUBSTRATE, waterQuality: 100, elapsedSeconds: 0,
    feedCooldown: 0, filterCooldown: 0, waterChangeCooldown: 0,
  };
}

function migrateLegacySave(save: LegacySaveData): LegacyV2SaveData {
  const tanks: Record<TankId, LegacyTankSaveData> = {
    'nano-20': emptyTank(),
    'standard-30': emptyTank(),
    'gallery-60': emptyTank(),
  };
  tanks[save.activeTankId] = {
    fish: save.fish,
    food: save.food,
    decor: save.decor,
    substrate: INITIAL_SUBSTRATE,
    waterQuality: save.waterQuality,
    elapsedSeconds: save.elapsedSeconds,
    feedCooldown: save.feedCooldown,
    filterCooldown: save.filterCooldown,
    waterChangeCooldown: save.waterChangeCooldown,
  };
  return { version: 2, savedAt: save.savedAt, activeTankId: save.activeTankId, tanks };
}

function migratedStage(fish: LegacyFishState): GrowthStage {
  const progress = fish.growthSeconds / FISH_SPECIES[fish.speciesId].growthSeconds;
  return progress >= 1 ? 'adult' : progress >= 0.35 ? 'subadult' : 'juvenile';
}

function migrateV2Save(save: LegacyV2SaveData): SaveData {
  const collection: CollectionState = {
    discoveredSpecies: [],
    records: [],
    events: [],
    unlockedDecor: [...INITIAL_DECOR_KINDS],
    photos: [],
    stats: { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 },
    achievements: [],
    observations: [],
  };
  const nameCounts = new Map<FishSpeciesId, number>();
  const usedFishIds = new Set<string>();
  let replacementFishId = 1;
  let eventId = 1;
  const addEvent = (event: Omit<CollectionEvent, 'id' | 'createdAt'>) => {
    collection.events.push({ ...event, id: `event-${eventId++}`, createdAt: save.savedAt });
  };
  const tanks = Object.fromEntries(TANK_IDS.map((tankId) => {
    const tank = save.tanks[tankId];
    const fish = tank.fish.map((item) => {
      const count = (nameCounts.get(item.speciesId) ?? 0) + 1;
      nameCounts.set(item.speciesId, count);
      let fishId = item.id;
      if (usedFishIds.has(fishId)) {
        do fishId = `fish-migrated-${replacementFishId++}`;
        while (usedFishIds.has(fishId));
      }
      usedFishIds.add(fishId);
      const highestStage = migratedStage(item);
      const migrated: FishState = {
        ...item,
        id: fishId,
        name: `${FISH_SPECIES[item.speciesId].name} ${count}`,
        highestStage,
      };
      const record: FishRecord = {
        id: fishId,
        name: migrated.name,
        speciesId: item.speciesId,
        tankId,
        ageSeconds: item.ageSeconds,
        growthSeconds: item.growthSeconds,
        highestStage,
        health: item.health,
        comfort: item.comfort,
        removed: false,
      };
      collection.records.push(record);
      if (!collection.discoveredSpecies.includes(item.speciesId)) {
        collection.discoveredSpecies.push(item.speciesId);
        addEvent({ type: 'discovery', tankId, fishId, speciesId: item.speciesId });
      }
      if (highestStage !== 'juvenile') {
        for (const stage of ['subadult', 'adult'] as const) {
          addEvent({ type: 'growth', tankId, fishId, speciesId: item.speciesId, stage });
          if (stage === highestStage) break;
        }
      }
      return migrated;
    });
    return [tankId, { ...tank, fish }];
  })) as Record<TankId, TankSaveData>;

  if (collection.records.some((record) => record.highestStage !== 'juvenile')) {
    collection.unlockedDecor.push('driftwood');
    addEvent({ type: 'unlock', tankId: save.activeTankId, decorKind: 'driftwood' });
  }
  if (collection.records.some((record) => record.highestStage === 'adult')) {
    collection.unlockedDecor.push('stone-cave');
    addEvent({ type: 'unlock', tankId: save.activeTankId, decorKind: 'stone-cave' });
  }
  if (collection.discoveredSpecies.length >= 4) {
    collection.unlockedDecor.push('anubias');
    addEvent({ type: 'unlock', tankId: save.activeTankId, decorKind: 'anubias' });
  }
  return {
    version: 3,
    savedAt: save.savedAt,
    activeTankId: save.activeTankId,
    tanks,
    collection,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSpeciesId(value: unknown): value is FishSpeciesId {
  return typeof value === 'string' && value in FISH_SPECIES;
}

function isTankId(value: unknown): value is TankId {
  return typeof value === 'string' && value in TANKS;
}

function isDecorKind(value: unknown): value is DecorKind {
  return typeof value === 'string' && value in DECOR_DEFINITIONS;
}

function isSubstrateKind(value: unknown): value is SubstrateKind {
  return typeof value === 'string' && value in SUBSTRATE_DEFINITIONS;
}

function isStage(value: unknown): value is GrowthStage {
  return typeof value === 'string' && STAGES.includes(value as GrowthStage);
}

function isLegacyFish(value: unknown): value is LegacyFishState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    isSpeciesId(value.speciesId) &&
    isNumber(value.ageSeconds) && value.ageSeconds >= 0 &&
    isNumber(value.growthSeconds) && value.growthSeconds >= 0 &&
    isNumber(value.health) && value.health >= 0 && value.health <= 100 &&
    isNumber(value.comfort) && value.comfort >= 0 && value.comfort <= 100 &&
    isNumber(value.hunger) && value.hunger >= 0 && value.hunger <= 100;
}

function isFish(value: unknown): value is FishState {
  if (!isLegacyFish(value)) return false;
  const extra = value as LegacyFishState & Partial<FishState>;
  return typeof extra.name === 'string' && extra.name.length > 0 && extra.name.length <= 40 &&
    isStage(extra.highestStage);
}

function isFood(value: unknown): value is FoodPelletState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    isNumber(value.x) && isNumber(value.y) && isNumber(value.z) &&
    isNumber(value.lifeSeconds) && value.lifeSeconds > 0 &&
    isNumber(value.maxLifeSeconds) && value.maxLifeSeconds > 0;
}

function isDecor(value: unknown): value is DecorPlacementState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    isDecorKind(value.kind) &&
    isNumber(value.x) && isNumber(value.z) && isNumber(value.rotation);
}

function isCareStats(value: unknown): value is CareStats {
  return isRecord(value) &&
    isNumber(value.fed) && isNumber(value.filters) && isNumber(value.waterChanges) &&
    isNumber(value.decorPlaced) && isNumber(value.photosTaken);
}

function isObservation(value: unknown): value is ObservationRecord {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.text === 'string' &&
    isTankId(value.tankId) &&
    isNumber(value.createdAt) &&
    (value.fishId === undefined || typeof value.fishId === 'string') &&
    (value.speciesId === undefined || isSpeciesId(value.speciesId));
}

function isLegacyDecor(value: unknown): value is DecorPlacementState {
  return isDecor(value) && LEGACY_DECOR_KINDS.includes(value.kind);
}

function isFishRecord(value: unknown): value is FishRecord {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 40 &&
    isSpeciesId(value.speciesId) && isTankId(value.tankId) &&
    isNumber(value.ageSeconds) && value.ageSeconds >= 0 &&
    isNumber(value.growthSeconds) && value.growthSeconds >= 0 &&
    isStage(value.highestStage) &&
    isNumber(value.health) && value.health >= 0 && value.health <= 100 &&
    isNumber(value.comfort) && value.comfort >= 0 && value.comfort <= 100 &&
    typeof value.removed === 'boolean';
}

function isCollectionEvent(value: unknown): value is CollectionEvent {
  if (!isRecord(value) || typeof value.id !== 'string' || !isNumber(value.createdAt) || value.createdAt < 0) {
    return false;
  }
  if (!['discovery', 'growth', 'unlock', 'achievement'].includes(String(value.type)) || !isTankId(value.tankId)) return false;
  if (value.type === 'unlock') return isDecorKind(value.decorKind);
  if (value.type === 'achievement') return typeof value.goalId === 'string';
  if (!isSpeciesId(value.speciesId) || typeof value.fishId !== 'string') return false;
  return value.type === 'discovery' || isStage(value.stage);
}

function isPhoto(value: unknown): value is AquariumPhoto {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' && value.name.length > 0 && value.name.length <= 40 &&
    isTankId(value.tankId) &&
    typeof value.image === 'string' && value.image.startsWith('data:image/jpeg;base64,') &&
    value.image.length <= MAX_PHOTO_IMAGE_LENGTH &&
    isNumber(value.createdAt) && value.createdAt >= 0 &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    Number.isInteger(value.fishCount) && Number(value.fishCount) >= 0;
}

function isCollection(value: unknown): value is CollectionState {
  if (!isRecord(value)) return false;
  return Array.isArray(value.discoveredSpecies) && value.discoveredSpecies.length <= Object.keys(FISH_SPECIES).length &&
    value.discoveredSpecies.every(isSpeciesId) &&
    new Set(value.discoveredSpecies).size === value.discoveredSpecies.length &&
    Array.isArray(value.records) && value.records.length <= 120 && value.records.every(isFishRecord) &&
    Array.isArray(value.events) && value.events.length <= 80 && value.events.every(isCollectionEvent) &&
    Array.isArray(value.unlockedDecor) && value.unlockedDecor.every(isDecorKind) &&
    new Set(value.unlockedDecor).size === value.unlockedDecor.length &&
    Array.isArray(value.photos) && value.photos.length <= MAX_PHOTOS && value.photos.every(isPhoto) &&
    (value.stats === undefined || isCareStats(value.stats)) &&
    (value.achievements === undefined || (Array.isArray(value.achievements) && value.achievements.every((item) => typeof item === 'string'))) &&
    (value.observations === undefined || (Array.isArray(value.observations) && value.observations.every(isObservation)));
}

function isTankSave(value: unknown, tankId: TankId): value is TankSaveData {
  return isRecord(value) &&
    Array.isArray(value.fish) && value.fish.length <= TANKS[tankId].maxFish && value.fish.every(isFish) &&
    Array.isArray(value.food) && value.food.length <= 24 && value.food.every(isFood) &&
    Array.isArray(value.decor) && value.decor.length <= TANK_DECOR_LIMITS[tankId] && value.decor.every(isDecor) &&
    (value.substrate === undefined || isSubstrateKind(value.substrate)) &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    isNumber(value.elapsedSeconds) && value.elapsedSeconds >= 0 &&
    isNumber(value.feedCooldown) && value.feedCooldown >= 0 &&
    isNumber(value.filterCooldown) && value.filterCooldown >= 0 &&
    isNumber(value.waterChangeCooldown) && value.waterChangeCooldown >= 0;
}

function isLegacyTankSave(value: unknown, tankId: TankId): value is LegacyTankSaveData {
  return isRecord(value) &&
    Array.isArray(value.fish) && value.fish.length <= TANKS[tankId].maxFish && value.fish.every(isLegacyFish) &&
    Array.isArray(value.food) && value.food.length <= 24 && value.food.every(isFood) &&
    Array.isArray(value.decor) && value.decor.length <= TANK_DECOR_LIMITS[tankId] && value.decor.every(isLegacyDecor) &&
    (value.substrate === undefined || isSubstrateKind(value.substrate)) &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    isNumber(value.elapsedSeconds) && value.elapsedSeconds >= 0 &&
    isNumber(value.feedCooldown) && value.feedCooldown >= 0 &&
    isNumber(value.filterCooldown) && value.filterCooldown >= 0 &&
    isNumber(value.waterChangeCooldown) && value.waterChangeCooldown >= 0;
}

function isSavedLayout(value: unknown): value is SavedLayout {
  return isRecord(value) &&
    Array.isArray(value.decor) && value.decor.every(isDecor) &&
    isSubstrateKind(value.substrate);
}

function isSaveData(value: unknown): value is SaveData {
  if (!isRecord(value) || !isRecord(value.tanks) || !isCollection(value.collection)) return false;
  const tanks = value.tanks;
  if (value.version !== 3 || !isNumber(value.savedAt) || !isTankId(value.activeTankId)) return false;
  if (!TANK_IDS.every((tankId) => isTankSave(tanks[tankId], tankId))) return false;
  if (value.layouts !== undefined) {
    if (!isRecord(value.layouts)) return false;
    for (const tankId of TANK_IDS) {
      const tankLayouts = value.layouts[tankId];
      if (!Array.isArray(tankLayouts) || tankLayouts.length !== 3) return false;
      for (const layout of tankLayouts) {
        if (layout !== null && !isSavedLayout(layout)) return false;
      }
    }
  }
  return true;
}

function isLegacyV2SaveData(value: unknown): value is LegacyV2SaveData {
  if (!isRecord(value) || !isRecord(value.tanks)) return false;
  const tanks = value.tanks;
  return value.version === 2 &&
    isNumber(value.savedAt) &&
    isTankId(value.activeTankId) &&
    TANK_IDS.every((tankId) => isLegacyTankSave(tanks[tankId], tankId));
}

function isLegacySaveData(value: unknown): value is LegacySaveData {
  return isRecord(value) &&
    value.version === 1 &&
    isNumber(value.savedAt) &&
    isTankId(value.activeTankId) &&
    Array.isArray(value.fish) && value.fish.length === 3 && value.fish.every(isLegacyFish) &&
    Array.isArray(value.food) && value.food.length <= 24 && value.food.every(isFood) &&
    Array.isArray(value.decor) && value.decor.length <= TANK_DECOR_LIMITS[value.activeTankId] && value.decor.every(isLegacyDecor) &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    isNumber(value.elapsedSeconds) && value.elapsedSeconds >= 0 &&
    isNumber(value.feedCooldown) && value.feedCooldown >= 0 &&
    isNumber(value.filterCooldown) && value.filterCooldown >= 0 &&
    isNumber(value.waterChangeCooldown) && value.waterChangeCooldown >= 0;
}
