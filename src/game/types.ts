import type { DecorKind, FishSpeciesId, SubstrateKind, TankId } from './config';
import type { AmbiencePresetId } from './Preferences';

export type GrowthStage = 'juvenile' | 'subadult' | 'adult';
export type CollectionTab = 'species' | 'events' | 'photos' | 'goals' | 'tanks' | 'observations';

export interface FishState {
  id: string;
  speciesId: FishSpeciesId;
  name: string;
  ageSeconds: number;
  growthSeconds: number;
  health: number;
  comfort: number;
  hunger: number;
  highestStage: GrowthStage;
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

export interface FishRecord {
  id: string;
  name: string;
  speciesId: FishSpeciesId;
  tankId: TankId;
  ageSeconds: number;
  growthSeconds: number;
  highestStage: GrowthStage;
  health: number;
  comfort: number;
  removed: boolean;
}

export interface CollectionEvent {
  id: string;
  type: 'discovery' | 'growth' | 'unlock' | 'achievement';
  createdAt: number;
  tankId: TankId;
  fishId?: string;
  speciesId?: FishSpeciesId;
  stage?: GrowthStage;
  decorKind?: DecorKind;
  goalId?: string;
}

export interface AquariumPhoto {
  id: string;
  name: string;
  tankId: TankId;
  image: string;
  createdAt: number;
  waterQuality: number;
  fishCount: number;
}

export interface CareStats {
  fed: number;
  filters: number;
  waterChanges: number;
  decorPlaced: number;
  photosTaken: number;
}

export interface ObservationRecord {
  id: string;
  text: string;
  tankId: TankId;
  fishId?: string;
  speciesId?: FishSpeciesId;
  createdAt: number;
}

export interface CollectionState {
  discoveredSpecies: FishSpeciesId[];
  records: FishRecord[];
  events: CollectionEvent[];
  unlockedDecor: DecorKind[];
  photos: AquariumPhoto[];
  stats?: CareStats;
  achievements?: string[];
  observations?: ObservationRecord[];
}

export interface GameSnapshot {
  activeTankId: TankId;
  fish: readonly FishState[];
  food: readonly FoodPelletState[];
  decor: readonly DecorPlacementState[];
  substrate: SubstrateKind;
  collection: CollectionState;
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
  substrate: SubstrateKind;
  waterQuality: number;
  elapsedSeconds: number;
  feedCooldown: number;
  filterCooldown: number;
  waterChangeCooldown: number;
}

export interface SavedLayout {
  decor: DecorPlacementState[];
  substrate: SubstrateKind;
}

export interface SaveData {
  version: 3;
  savedAt: number;
  activeTankId: TankId;
  tanks: Record<TankId, TankSaveData>;
  collection: CollectionState;
  layouts?: Record<TankId, Array<SavedLayout | null>>;
}

export interface ActionResult {
  ok: boolean;
  reason?: 'cooldown' | 'capacity' | 'bounds' | 'occupied' | 'not-found' | 'locked';
}

export type GameIntent =
  | { type: 'toggle-management' }
  | { type: 'close-management' }
  | { type: 'select-tank'; tankId: TankId }
  | { type: 'add-fish'; speciesId: FishSpeciesId }
  | { type: 'remove-fish'; id: string }
  | { type: 'reset-camera' }
  | { type: 'toggle-mute' }
  | { type: 'toggle-lamp' }
  | { type: 'set-lamp-brightness'; value: number }
  | { type: 'toggle-settings' }
  | { type: 'close-settings' }
  | { type: 'set-volume'; group: 'master' | 'ambience' | 'music' | 'sfx'; value: number }
  | { type: 'set-quality'; quality: 'eco' | 'balanced' | 'high' | 'cinematic' }
  | { type: 'set-scene-brightness'; value: number }
  | { type: 'set-ambience'; ambience: AmbiencePresetId }
  | { type: 'set-reduced-motion'; enabled: boolean }
  | { type: 'start-tutorial' }
  | { type: 'complete-tutorial' }
  | { type: 'close-tutorial' }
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
  | { type: 'set-substrate'; kind: SubstrateKind }
  | { type: 'undo-decor' }
  | { type: 'redo-decor' }
  | { type: 'apply-template'; templateId: string }
  | { type: 'save-layout'; slot: number }
  | { type: 'load-layout'; slot: number }
  | { type: 'clear-decor' }
  | { type: 'close-decor' }
  | { type: 'toggle-collection' }
  | { type: 'close-collection' }
  | { type: 'set-collection-tab'; tab: CollectionTab }
  | { type: 'toggle-photo-mode' }
  | { type: 'close-photo-mode' }
  | { type: 'capture-photo' }
  | { type: 'save-photo'; image: string }
  | { type: 'remove-photo'; id: string }
  | { type: 'reset-game' };
