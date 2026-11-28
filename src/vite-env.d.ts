/// <reference types="vite/client" />

interface ThreeGameDiagnostics {
  ready: boolean;
  frame: number;
  elapsed: number;
  paused: boolean;
  reducedMotion: boolean;
  tank: {
    id: string;
    capacityLiters: number;
    maxFish: number;
  };
  managementOpen: boolean;
  fishCount: number;
  fish: Array<{
    id: string;
    position: { x: number; y: number; z: number };
    growth: number;
    stage: 'juvenile' | 'adult';
    comfort: number;
    hunger: number;
  }>;
  foodCount: number;
  decor: Array<{
    id: string;
    kind: 'rock' | 'driftwood' | 'plant';
    x: number;
    z: number;
    rotation: number;
  }>;
  placement: {
    open: boolean;
    tool: 'rock' | 'driftwood' | 'plant' | null;
    selectedId: string | null;
  };
  waterQuality: number;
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
  projectDecorPoint(x: number, z: number): { x: number; y: number } | Promise<{ x: number; y: number }>;
  setPausedForScreenshot(paused: boolean): void | Promise<void>;
  setReducedMotion(enabled: boolean): void | Promise<void>;
  hideDebugUi(hidden: boolean): void | Promise<void>;
}

interface Window {
  __THREE_GAME_DIAGNOSTICS__?: ThreeGameDiagnostics;
  __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks;
}
