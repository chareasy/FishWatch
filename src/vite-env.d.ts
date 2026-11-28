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
  };
  fishCount: number;
  fish: Array<{
    id: string;
    position: { x: number; y: number; z: number };
  }>;
  waterQuality: number;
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
  setPausedForScreenshot(paused: boolean): void | Promise<void>;
  setReducedMotion(enabled: boolean): void | Promise<void>;
  hideDebugUi(hidden: boolean): void | Promise<void>;
}

interface Window {
  __THREE_GAME_DIAGNOSTICS__?: ThreeGameDiagnostics;
  __THREE_GAME_TEST_HOOKS__?: ThreeGameTestHooks;
}
