import type { FishSpeciesId, TankId } from './config';

export interface FishState {
  id: string;
  speciesId: FishSpeciesId;
  ageSeconds: number;
  health: number;
  comfort: number;
}

export interface GameSnapshot {
  activeTankId: TankId;
  fish: readonly FishState[];
  waterQuality: number;
  elapsedSeconds: number;
  paused: boolean;
}

export type GameIntent =
  | { type: 'reset-camera' }
  | { type: 'toggle-pause' }
  | { type: 'toggle-ui' };
