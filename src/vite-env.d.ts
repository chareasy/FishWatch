/// <reference types="vite/client" />

import type { AudioDiagnostics } from './assets/GameAudio';
import type { QualityPresetId } from './assets/QualityPresets';
import type { RenderPipelineDiagnostics } from './core/RenderPipeline';
import type { DecorKind, FishSpeciesId, SubstrateKind } from './game/config';
import type { DayPhase } from './game/DayNightCycle';
import type { CollectionEvent, GrowthStage } from './game/types';

interface ThreeGameDiagnostics {
  ready: boolean;
  frame: number;
  elapsed: number;
  paused: boolean;
  reducedMotion: boolean;
  quality: QualityPresetId;
  post: RenderPipelineDiagnostics;
  dayNight: {
    timeOfDay: number;
    clock: string;
    phase: DayPhase;
    daylight: number;
    ambience: 'underwater-flow' | 'planted-tank' | 'night-tank';
    activeAmbience: 'underwater-flow' | 'planted-tank' | 'night-tank' | null;
  };
  lighting: {
    keyIntensity: number;
    hemisphereIntensity: number;
    exposure: number;
    sceneBrightness: number;
    ambience: 'cozy' | 'fresh' | 'calm';
  };
  tank: {
    id: string;
    capacityLiters: number;
    maxFish: number;
  };
  managementOpen: boolean;
  settingsOpen: boolean;
  tutorialOpen: boolean;
  tutorialCompleted: boolean;
  lampOn: boolean;
  lampBrightness: number;
  collectionOpen: boolean;
  photoMode: boolean;
  capturing: boolean;
  fishCount: number;
  fish: Array<{
    id: string;
    speciesId: FishSpeciesId;
    name: string;
    position: { x: number; y: number; z: number };
    velocity: { x: number; y: number; z: number };
    resting: boolean;
    feeding: boolean;
    feedingIntensity: number;
    growth: number;
    stage: GrowthStage;
    comfort: number;
    hunger: number;
    health: number;
    ageSeconds: number;
  }>;
  foodCount: number;
  decor: Array<{
    id: string;
    kind: DecorKind;
    x: number;
    z: number;
    rotation: number;
  }>;
  renderedDecorIds: string[];
  collection: {
    discoveredSpecies: FishSpeciesId[];
    recordCount: number;
    eventCount: number;
    latestEvent: CollectionEvent | null;
    unlockedDecor: DecorKind[];
    photoCount: number;
  };
  placement: {
    open: boolean;
    tool: DecorKind | null;
    selectedId: string | null;
  };
  waterQuality: number;
  substrate: SubstrateKind;
  cooldowns: {
    feed: number;
    filter: number;
    waterChange: number;
  };
  savedAt: number | null;
  saveError: boolean;
  offlineSeconds: number;
  camera: {
    position: { x: number; y: number; z: number };
  };
  renderer: {
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
  };
  canvas: {
    clientWidth: number;
    clientHeight: number;
    width: number;
    height: number;
    dpr: number;
  };
}

interface ThreeGameTestHooks {
  seed(value: number): void | Promise<void>;
  setState(name: string): { state: string } | Promise<{ state: string }>;
  advance(seconds: number): void | Promise<void>;
  setWaterQuality(quality: number): void | Promise<void>;
  selectTank(tankId: 'nano-20' | 'standard-30' | 'gallery-60'): void | Promise<void>;
  saveNow(): void | Promise<void>;
  capturePhoto(): Promise<boolean>;
  projectDecorPoint(x: number, z: number): { x: number; y: number } | Promise<{ x: number; y: number }>;
  setPausedForScreenshot(paused: boolean): void | Promise<void>;
  setReducedMotion(enabled: boolean): void | Promise<void>;
  hideDebugUi(hidden: boolean): void | Promise<void>;
}

declare global {
  interface Window {
    __FISHWATCH_AUDIO_DIAGNOSTICS__?: AudioDiagnostics;
    __THREE_GAME_DIAGNOSTICS__?: ThreeGameDiagnostics;
    __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks;
  }
}
