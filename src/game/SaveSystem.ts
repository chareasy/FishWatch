import { DECOR_DEFINITIONS, FISH_SPECIES, TANKS } from './config';
import type { TankId } from './config';
import type { DecorPlacementState, FishState, FoodPelletState, SaveData, TankSaveData } from './types';

const SAVE_KEY = 'fishwatch2-save-v1';
const TANK_IDS = Object.keys(TANKS) as TankId[];

interface LegacySaveData {
  version: 1;
  savedAt: number;
  activeTankId: TankId;
  fish: FishState[];
  food: FoodPelletState[];
  decor: DecorPlacementState[];
  waterQuality: number;
  elapsedSeconds: number;
  feedCooldown: number;
  filterCooldown: number;
  waterChangeCooldown: number;
}

export class SaveSystem {
  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (isSaveData(parsed)) return parsed;
      return isLegacySaveData(parsed) ? migrateLegacySave(parsed) : null;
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

function migrateLegacySave(save: LegacySaveData): SaveData {
  const tanks: Record<TankId, TankSaveData> = {
    'nano-20': {
      fish: [], food: [], decor: [], waterQuality: 100, elapsedSeconds: 0,
      feedCooldown: 0, filterCooldown: 0, waterChangeCooldown: 0,
    },
    'standard-30': {
      fish: [], food: [], decor: [], waterQuality: 100, elapsedSeconds: 0,
      feedCooldown: 0, filterCooldown: 0, waterChangeCooldown: 0,
    },
    'gallery-60': {
      fish: [], food: [], decor: [], waterQuality: 100, elapsedSeconds: 0,
      feedCooldown: 0, filterCooldown: 0, waterChangeCooldown: 0,
    },
  };
  tanks[save.activeTankId] = {
    fish: save.fish,
    food: save.food,
    decor: save.decor,
    waterQuality: save.waterQuality,
    elapsedSeconds: save.elapsedSeconds,
    feedCooldown: save.feedCooldown,
    filterCooldown: save.filterCooldown,
    waterChangeCooldown: save.waterChangeCooldown,
  };
  return { version: 2, savedAt: save.savedAt, activeTankId: save.activeTankId, tanks };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isFish(value: unknown): value is FishState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.speciesId === 'string' &&
    value.speciesId in FISH_SPECIES &&
    isNumber(value.ageSeconds) && value.ageSeconds >= 0 &&
    isNumber(value.growthSeconds) && value.growthSeconds >= 0 &&
    isNumber(value.health) && value.health >= 0 && value.health <= 100 &&
    isNumber(value.comfort) && value.comfort >= 0 && value.comfort <= 100 &&
    isNumber(value.hunger) && value.hunger >= 0 && value.hunger <= 100;
}

function isFood(value: unknown): value is FoodPelletState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    isNumber(value.x) &&
    isNumber(value.y) &&
    isNumber(value.z) &&
    isNumber(value.lifeSeconds) && value.lifeSeconds > 0 &&
    isNumber(value.maxLifeSeconds) && value.maxLifeSeconds > 0;
}

function isDecor(value: unknown): value is DecorPlacementState {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.kind === 'string' &&
    value.kind in DECOR_DEFINITIONS &&
    isNumber(value.x) &&
    isNumber(value.z) &&
    isNumber(value.rotation);
}

function isTankSave(value: unknown, tankId: TankId): value is TankSaveData {
  return isRecord(value) &&
    Array.isArray(value.fish) && value.fish.length <= TANKS[tankId].maxFish && value.fish.every(isFish) &&
    Array.isArray(value.food) && value.food.length <= 24 && value.food.every(isFood) &&
    Array.isArray(value.decor) && value.decor.length <= 18 && value.decor.every(isDecor) &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    isNumber(value.elapsedSeconds) && value.elapsedSeconds >= 0 &&
    isNumber(value.feedCooldown) && value.feedCooldown >= 0 &&
    isNumber(value.filterCooldown) && value.filterCooldown >= 0 &&
    isNumber(value.waterChangeCooldown) && value.waterChangeCooldown >= 0;
}

function isSaveData(value: unknown): value is SaveData {
  if (!isRecord(value) || !isRecord(value.tanks)) return false;
  const tanks = value.tanks;
  return value.version === 2 &&
    isNumber(value.savedAt) &&
    typeof value.activeTankId === 'string' &&
    value.activeTankId in TANKS &&
    TANK_IDS.every((tankId) => isTankSave(tanks[tankId], tankId));
}

function isLegacySaveData(value: unknown): value is LegacySaveData {
  return isRecord(value) &&
    value.version === 1 &&
    isNumber(value.savedAt) &&
    typeof value.activeTankId === 'string' &&
    value.activeTankId in TANKS &&
    Array.isArray(value.fish) && value.fish.length === 3 && value.fish.every(isFish) &&
    Array.isArray(value.food) && value.food.length <= 24 && value.food.every(isFood) &&
    Array.isArray(value.decor) && value.decor.length <= 18 && value.decor.every(isDecor) &&
    isNumber(value.waterQuality) && value.waterQuality >= 0 && value.waterQuality <= 100 &&
    isNumber(value.elapsedSeconds) && value.elapsedSeconds >= 0 &&
    isNumber(value.feedCooldown) && value.feedCooldown >= 0 &&
    isNumber(value.filterCooldown) && value.filterCooldown >= 0 &&
    isNumber(value.waterChangeCooldown) && value.waterChangeCooldown >= 0;
}
