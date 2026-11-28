import { DECOR_DEFINITIONS, FISH_SPECIES, TANKS } from './config';
import type { DecorPlacementState, FishState, FoodPelletState, SaveData } from './types';

const SAVE_KEY = 'fishwatch2-save-v1';

export class SaveSystem {
  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isSaveData(parsed) ? parsed : null;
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
    isNumber(value.health) &&
    isNumber(value.comfort) &&
    isNumber(value.hunger);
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

function isSaveData(value: unknown): value is SaveData {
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
