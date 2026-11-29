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

export interface Preferences {
  tutorialCompleted: boolean;
  audio: AudioPreferences;
  lamp: LampPreferences;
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

function isQualityPresetId(value: unknown): value is QualityPresetId {
  return value === 'eco' || value === 'balanced' || value === 'high' || value === 'cinematic';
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
