import type { DecorKind, FishSpeciesId, TankId } from './config';

export interface FishState {
  id: string;
  speciesId: FishSpeciesId;
  ageSeconds: number;
  growthSeconds: number;
  health: number;
  comfort: number;
  hunger: number;
}

export interface FoodPelletState {
  id: string;
  x: number;
  y: number;
  z: number;
  lifeSeconds: number;
  maxLifeSeconds: number;
}

export interface DecorPlacementState {
  id: string;
  kind: DecorKind;
  x: number;
  z: number;
  rotation: number;
}

export interface GameSnapshot {
  activeTankId: TankId;
  fish: readonly FishState[];
  food: readonly FoodPelletState[];
  decor: readonly DecorPlacementState[];
  waterQuality: number;
  elapsedSeconds: number;
  paused: boolean;
  feedCooldown: number;
  filterCooldown: number;
  waterChangeCooldown: number;
  lastSavedAt: number | null;
  saveError: boolean;
  offlineSeconds: number;
}

export interface TankSaveData {
  fish: FishState[];
  food: FoodPelletState[];
  decor: DecorPlacementState[];
  waterQuality: number;
  elapsedSeconds: number;
  feedCooldown: number;
  filterCooldown: number;
  waterChangeCooldown: number;
}

export interface SaveData {
  version: 2;
  savedAt: number;
  activeTankId: TankId;
  tanks: Record<TankId, TankSaveData>;
}

export interface ActionResult {
  ok: boolean;
  reason?: 'cooldown' | 'capacity' | 'bounds' | 'occupied' | 'not-found';
}

export type GameIntent =
  | { type: 'toggle-management' }
  | { type: 'close-management' }
  | { type: 'select-tank'; tankId: TankId }
  | { type: 'add-fish'; speciesId: FishSpeciesId }
  | { type: 'remove-fish'; id: string }
  | { type: 'reset-camera' }
  | { type: 'toggle-pause' }
  | { type: 'toggle-ui' }
  | { type: 'feed' }
  | { type: 'maintain-filter' }
  | { type: 'change-water' }
  | { type: 'toggle-decor' }
  | { type: 'select-decor-tool'; kind: DecorKind | null }
  | { type: 'place-decor'; kind: DecorKind; x: number; z: number }
  | { type: 'select-decor'; id: string | null }
  | { type: 'move-decor'; id: string; x: number; z: number }
  | { type: 'rotate-decor'; id: string }
  | { type: 'remove-decor'; id: string }
  | { type: 'close-decor' }
  | { type: 'reset-game' };
