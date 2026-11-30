export interface AudioPreferences {
  master: number;
  ambience: number;
  music: number;
  sfx: number;
  muted: boolean;
}

import type { QualityPresetId } from '../assets/QualityPresets';

export interface LampPreferences {
  on: boolean;
  brightness: number;
}

export type AmbiencePresetId = 'cozy' | 'fresh' | 'calm';

export interface ScenePreferences {
  /** Multiplier on the renderer exposure, so players can lift the whole view. */
  brightness: number;
  ambience: AmbiencePresetId;
}

export interface Preferences {
  tutorialCompleted: boolean;
  audio: AudioPreferences;
  lamp: LampPreferences;
  scene: ScenePreferences;
  quality: QualityPresetId;
  reducedMotion: boolean;
}

const PREFERENCES_KEY = 'fishwatch2-preferences-v1';

const DEFAULT_AUDIO: AudioPreferences = {
  master: 1.0,
  ambience: 0.7,
  music: 0.5,
  sfx: 0.8,
  muted: false,
};

const DEFAULT_LAMP: LampPreferences = {
  on: true,
  brightness: 0.8,
};

const DEFAULT_SCENE: ScenePreferences = {
  brightness: 1,
  ambience: 'cozy',
};

export const SCENE_BRIGHTNESS_RANGE = { min: 0.75, max: 1.35 } as const;

function isQualityPresetId(value: unknown): value is QualityPresetId {
  return value === 'eco' || value === 'balanced' || value === 'high' || value === 'cinematic';
}

function isAmbiencePresetId(value: unknown): value is AmbiencePresetId {
  return value === 'cozy' || value === 'fresh' || value === 'calm';
}

function defaultQuality(): QualityPresetId {
  if (typeof window === 'undefined') return 'high';
  return window.matchMedia('(pointer: coarse)').matches ? 'balanced' : 'high';
}

function defaultPreferences(): Preferences {
  return {
    tutorialCompleted: false,
    audio: { ...DEFAULT_AUDIO },
    lamp: { ...DEFAULT_LAMP },
    scene: { ...DEFAULT_SCENE },
    quality: defaultQuality(),
    reducedMotion: false,
  };
}

export function loadPreferences(): Preferences {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return defaultPreferences();
    const parsed = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return defaultPreferences();
    return {
      tutorialCompleted: typeof parsed.tutorialCompleted === 'boolean' ? parsed.tutorialCompleted : false,
      audio: {
        master: typeof parsed.audio?.master === 'number' ? Math.max(0, Math.min(1, parsed.audio.master)) : DEFAULT_AUDIO.master,
        ambience: typeof parsed.audio?.ambience === 'number' ? Math.max(0, Math.min(1, parsed.audio.ambience)) : DEFAULT_AUDIO.ambience,
        music: typeof parsed.audio?.music === 'number' ? Math.max(0, Math.min(1, parsed.audio.music)) : DEFAULT_AUDIO.music,
        sfx: typeof parsed.audio?.sfx === 'number' ? Math.max(0, Math.min(1, parsed.audio.sfx)) : DEFAULT_AUDIO.sfx,
        muted: typeof parsed.audio?.muted === 'boolean' ? parsed.audio.muted : DEFAULT_AUDIO.muted,
      },
      lamp: {
        on: typeof parsed.lamp?.on === 'boolean' ? parsed.lamp.on : DEFAULT_LAMP.on,
        brightness: typeof parsed.lamp?.brightness === 'number' ? Math.max(0, Math.min(1, parsed.lamp.brightness)) : DEFAULT_LAMP.brightness,
      },
      scene: {
        brightness: typeof parsed.scene?.brightness === 'number'
          ? Math.max(SCENE_BRIGHTNESS_RANGE.min, Math.min(SCENE_BRIGHTNESS_RANGE.max, parsed.scene.brightness))
          : DEFAULT_SCENE.brightness,
        ambience: isAmbiencePresetId(parsed.scene?.ambience) ? parsed.scene.ambience : DEFAULT_SCENE.ambience,
      },
      quality: isQualityPresetId(parsed.quality) ? parsed.quality : defaultQuality(),
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : false,
    };
  } catch {
    return defaultPreferences();
  }
}

export function savePreferences(prefs: Preferences): boolean {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export function resetPreferences(): void {
  try {
    localStorage.removeItem(PREFERENCES_KEY);
  } catch {
    // ignore
  }
}
