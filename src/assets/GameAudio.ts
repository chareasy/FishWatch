import {
  ALL_AUDIO_CUES,
  type AudioCueDefinition,
  type AudioGroup,
} from './audioManifest';

export type AmbienceId = 'underwater-flow' | 'planted-tank' | 'night-tank';
export type MusicId = 'background-music';
export type SfxId =
  | 'feed-sprinkle'
  | 'pellet-drop'
  | 'bubble-rise'
  | 'filter-start'
  | 'water-pour'
  | 'ui-confirm'
  | 'growth-chime'
  | 'fish-gulp'
  | 'decor-place'
  | 'photo-shutter';
export type AudioCueId = AmbienceId | MusicId | SfxId;

export interface AudioDiagnostics {
  unlocked: boolean;
  muted: boolean;
  paused: boolean;
  ambienceId: AmbienceId | null;
  musicPlaying: boolean;
  loadedCount: number;
  failedCount: number;
  activeSources: number;
}

type GroupVolumes = Record<AudioGroup, number>;

interface SourceRecord {
  id: AudioCueId;
  group: AudioGroup;
  source: AudioBufferSourceNode;
  gain: GainNode;
  stopping: boolean;
}

interface AmbienceRecord extends SourceRecord {
  group: 'ambience';
}

interface AudioDiagnosticsWindow extends Window {
  __FISHWATCH_AUDIO_DIAGNOSTICS__?: AudioDiagnostics;
}

interface AudioContextWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const CUE_BY_ID = new Map<string, AudioCueDefinition>(
  ALL_AUDIO_CUES.map((cue) => [cue.id, cue]),
);
const MAX_SFX_VOICES = 4;
const AMBIENCE_FADE_SECONDS = 0.35;

function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

// Audio stays inactive until a user gesture, and playback failures never interrupt gameplay.
export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private groupNodes: Record<AudioGroup, GainNode> | null = null;
  private groupVolumes: GroupVolumes = { ambience: 1, sfx: 1, music: 1 };
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly loads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failedCues = new Set<string>();
  private readonly sources = new Set<SourceRecord>();
  private readonly sfxVoices = new Map<string, Set<SourceRecord>>();
  private currentAmbience: AmbienceRecord | null = null;
  private ambienceId: AmbienceId | null = null;
  private ambienceGeneration = 0;
  private currentMusic: AmbienceRecord | null = null;
  private musicGeneration = 0;
  private unlockPromise: Promise<boolean> | null = null;
  private muted = false;
  private masterVolume = 1;
  private paused = false;
  private disposed = false;

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('pointerdown', this.handleGesture, true);
    window.addEventListener('keydown', this.handleGesture, true);
    this.publishDiagnostics();
  }

  /** Create/resume the context. Safe to call repeatedly and outside a gesture. */
  async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.context?.state === 'running') {
      this.publishDiagnostics();
      return true;
    }
    if (this.unlockPromise) return this.unlockPromise;

    this.unlockPromise = this.createAndResumeContext();
    try {
      return await this.unlockPromise;
    } finally {
      this.unlockPromise = null;
    }
  }

  playSfx(id: SfxId): void {
    if (this.disposed || this.paused || !this.context || !this.groupNodes) return;
    const cue = CUE_BY_ID.get(id);
    if (!cue || cue.group !== 'sfx') return;
    void this.startSfx(cue);
  }

  playAmbience(id: AmbienceId): void {
    if (this.disposed || !this.context) return;
    const cue = CUE_BY_ID.get(id);
    if (!cue || cue.group !== 'ambience') return;

    const generation = ++this.ambienceGeneration;
    this.ambienceId = id;
    this.publishDiagnostics();
    void this.startAmbience(cue, generation);
  }

  /** Fade out the current ambience without affecting one-shot SFX. */
  stopAmbience(): void {
    if (this.disposed) return;
    this.ambienceGeneration += 1;
    this.ambienceId = null;
    if (this.currentAmbience) this.fadeOutRecord(this.currentAmbience);
    this.publishDiagnostics();
  }

  playMusic(id: MusicId): void {
    if (this.disposed || !this.context) return;
    const cue = CUE_BY_ID.get(id);
    if (!cue || cue.group !== 'music') return;

    const generation = ++this.musicGeneration;
    void this.startMusic(cue, generation);
  }

  stopMusic(): void {
    if (this.disposed) return;
    this.musicGeneration += 1;
    if (this.currentMusic) this.fadeOutRecord(this.currentMusic);
    this.currentMusic = null;
    this.publishDiagnostics();
  }

  setMuted(value: boolean): void {
    if (this.disposed) return;
    this.muted = value;
    this.rampParam(this.master?.gain, this.muted ? 0 : this.masterVolume);
    this.publishDiagnostics();
  }

  setMasterVolume(value: number): void {
    if (this.disposed) return;
    this.masterVolume = clampVolume(value);
    this.rampParam(this.master?.gain, this.muted ? 0 : this.masterVolume);
  }

  setGroupVolume(group: AudioGroup, value: number): void {
    if (this.disposed) return;
    this.groupVolumes[group] = clampVolume(value);
    this.rampParam(this.groupNodes?.[group].gain, this.groupVolumes[group]);
  }

  setPaused(value: boolean): void {
    if (this.disposed) return;
    this.paused = value;
    const context = this.context;
    if (context) {
      const operation = value ? context.suspend() : context.resume();
      void operation.catch(() => undefined);
    }
    this.publishDiagnostics();
  }

  /** Optionally warm the cache after a gesture; failures remain non-fatal. */
  async preload(): Promise<void> {
    if (this.disposed || !this.context) return;
    await Promise.all(ALL_AUDIO_CUES.map((cue) => this.loadCue(cue)));
  }

  getDiagnostics(): AudioDiagnostics {
    return {
      unlocked: !this.disposed && this.context?.state === 'running',
      muted: this.muted,
      paused: this.paused,
      ambienceId: this.ambienceId,
      musicPlaying: this.currentMusic !== null,
      loadedCount: this.buffers.size,
      failedCount: this.failedCues.size,
      activeSources: this.sources.size,
    };
  }

  /** Idempotent. Also removes gesture listeners and the global diagnostics. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ambienceGeneration += 1;
    this.ambienceId = null;
    this.currentAmbience = null;
    this.musicGeneration += 1;
    this.currentMusic = null;

    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleGesture, true);
      window.removeEventListener('keydown', this.handleGesture, true);
      const target = window as unknown as AudioDiagnosticsWindow;
      if (target.__FISHWATCH_AUDIO_DIAGNOSTICS__ === this.lastPublishedDiagnostics) {
        delete target.__FISHWATCH_AUDIO_DIAGNOSTICS__;
      }
    }

    for (const record of [...this.sources]) this.stopRecord(record);
    this.sfxVoices.clear();
    this.buffers.clear();
    this.loads.clear();
    this.failedCues.clear();

    for (const node of Object.values(this.groupNodes ?? {})) node.disconnect();
    this.master?.disconnect();
    this.groupNodes = null;
    this.master = null;
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => undefined);
    }
    this.context = null;
    this.lastPublishedDiagnostics = null;
  }

  private lastPublishedDiagnostics: AudioDiagnostics | null = null;

  private readonly handleGesture = (): void => {
    void this.unlock();
  };

  private async createAndResumeContext(): Promise<boolean> {
    try {
      if (!this.context) {
        const AudioContextConstructor =
          window.AudioContext ??
          (window as unknown as AudioContextWindow).webkitAudioContext;
        if (!AudioContextConstructor) return false;

        const context = new AudioContextConstructor();
        const master = context.createGain();
        const ambience = context.createGain();
        const music = context.createGain();
        const sfx = context.createGain();
        master.gain.value = this.muted ? 0 : this.masterVolume;
        ambience.gain.value = this.groupVolumes.ambience;
        music.gain.value = this.groupVolumes.music;
        sfx.gain.value = this.groupVolumes.sfx;
        ambience.connect(master);
        music.connect(master);
        sfx.connect(master);
        master.connect(context.destination);
        this.context = context;
        this.master = master;
        this.groupNodes = { ambience, music, sfx };
      }

      if (this.paused && this.context.state === 'running') {
        await this.context.suspend();
      } else if (!this.paused && this.context.state !== 'running') {
        await this.context.resume();
      }
      this.publishDiagnostics();
      return !this.disposed && this.context?.state === 'running';
    } catch {
      this.publishDiagnostics();
      return false;
    }
  }

  private async loadCue(cue: AudioCueDefinition): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(cue.id);
    if (cached) return cached;
    const pending = this.loads.get(cue.id);
    if (pending) return pending;

    const load = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(cue.src);
        if (!response.ok) throw new Error(`Audio request failed: ${response.status}`);
        const encoded = await response.arrayBuffer();
        const context = this.context;
        if (!context || this.disposed) return null;
        const buffer = await context.decodeAudioData(encoded);
        if (this.disposed) return null;
        this.buffers.set(cue.id, buffer);
        this.failedCues.delete(cue.id);
        this.publishDiagnostics();
        return buffer;
      } catch {
        this.failedCues.add(cue.id);
        this.publishDiagnostics();
        return null;
      }
    })();

    this.loads.set(cue.id, load);
    try {
      return await load;
    } finally {
      if (this.loads.get(cue.id) === load) this.loads.delete(cue.id);
    }
  }

  private async startSfx(cue: AudioCueDefinition): Promise<void> {
    try {
      const buffer = await this.loadCue(cue);
      if (!buffer || this.disposed || this.paused || !this.context || !this.groupNodes) return;

      let voices = this.sfxVoices.get(cue.id);
      if (!voices) {
        voices = new Set();
        this.sfxVoices.set(cue.id, voices);
      }
      while (voices.size >= MAX_SFX_VOICES) {
        const oldest = voices.values().next().value as SourceRecord | undefined;
        if (!oldest) break;
        this.stopRecord(oldest);
      }

      const record = this.createRecord(cue, buffer, 'sfx');
      voices.add(record);
      this.sources.add(record);
      try {
        record.source.start();
      } catch {
        this.stopRecord(record);
        return;
      }
      this.publishDiagnostics();
    } catch {
      // Load failures are already reflected in diagnostics; playback is optional.
    }
  }

  private async startAmbience(cue: AudioCueDefinition, generation: number): Promise<void> {
    try {
      const buffer = await this.loadCue(cue);
      if (
        !buffer ||
        this.disposed ||
        generation !== this.ambienceGeneration ||
        !this.context ||
        !this.groupNodes
      ) return;

      const record = this.createRecord(cue, buffer, 'ambience') as AmbienceRecord;
      this.sources.add(record);
      try {
        record.source.start();
      } catch {
        this.stopRecord(record);
        return;
      }
      if (this.currentAmbience) this.fadeOutRecord(this.currentAmbience);
      this.currentAmbience = record;
      this.publishDiagnostics();
    } catch {
      // Keep the previous ambience (if any) playing when a switch fails.
    }
  }

  private async startMusic(cue: AudioCueDefinition, generation: number): Promise<void> {
    try {
      const buffer = await this.loadCue(cue);
      if (
        !buffer ||
        this.disposed ||
        generation !== this.musicGeneration ||
        !this.context ||
        !this.groupNodes
      ) return;

      const record = this.createRecord(cue, buffer, 'music') as AmbienceRecord;
      this.sources.add(record);
      try {
        record.source.start();
      } catch {
        this.stopRecord(record);
        return;
      }
      if (this.currentMusic) this.fadeOutRecord(this.currentMusic);
      this.currentMusic = record;
      this.publishDiagnostics();
    } catch {
      // Keep the previous music (if any) playing when a switch fails.
    }
  }

  private createRecord(
    cue: AudioCueDefinition,
    buffer: AudioBuffer,
    group: AudioGroup,
  ): SourceRecord {
    const context = this.context;
    const groupNodes = this.groupNodes;
    if (!context || !groupNodes) throw new Error('Audio context is not ready');

    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = cue.loop;
    gain.gain.value = clampVolume(cue.volume);
    source.connect(gain);
    gain.connect(groupNodes[group]);

    const record: SourceRecord = {
      id: cue.id as AudioCueId,
      group,
      source,
      gain,
      stopping: false,
    };
    source.onended = () => this.releaseRecord(record);
    return record;
  }

  private fadeOutRecord(record: SourceRecord): void {
    if (record.stopping) return;
    record.stopping = true;
    const now = this.context?.currentTime ?? 0;
    const gain = record.gain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + AMBIENCE_FADE_SECONDS);
    try {
      record.source.stop(now + AMBIENCE_FADE_SECONDS);
    } catch {
      this.releaseRecord(record);
    }
  }

  private stopRecord(record: SourceRecord): void {
    if (record.stopping) return;
    record.stopping = true;
    this.releaseRecord(record);
    try {
      record.source.stop();
    } catch {
      // A source can already have ended between selection and stop().
    }
  }

  private releaseRecord(record: SourceRecord): void {
    if (!this.sources.delete(record)) return;
    record.source.onended = null;
    record.source.disconnect();
    record.gain.disconnect();
    const voices = this.sfxVoices.get(record.id);
    voices?.delete(record);
    if (voices?.size === 0) this.sfxVoices.delete(record.id);
    if (this.currentAmbience === record) this.currentAmbience = null;
    this.publishDiagnostics();
  }

  private rampParam(param: AudioParam | undefined, value: number): void {
    if (!param || !this.context) return;
    const now = this.context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, 0.015);
  }

  private publishDiagnostics(): void {
    if (this.disposed || typeof window === 'undefined') return;
    const diagnostics = this.getDiagnostics();
    this.lastPublishedDiagnostics = diagnostics;
    (window as unknown as AudioDiagnosticsWindow).__FISHWATCH_AUDIO_DIAGNOSTICS__ = diagnostics;
  }
}
