import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AquariumAssets } from '../assets/AquariumAssets';
import { GameAudio, type AmbienceId } from '../assets/GameAudio';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { RenderPipeline } from '../core/RenderPipeline';
import { AquariumWorld } from '../entities/AquariumWorld';
import { DecorField } from '../entities/DecorField';
import { Fish } from '../entities/Fish';
import { FoodPellets } from '../entities/FoodPellets';
import { getQualityPreset } from '../assets/QualityPresets';
import type { QualityPreset, QualityPresetId } from '../assets/QualityPresets';
import { DECOR_DEFINITIONS, FISH_SPECIES, MAX_PHOTO_IMAGE_LENGTH, STAGE_GOALS } from './config';
import type { DecorKind, FishSpeciesId } from './config';
import { getDayNightState, type DayNightState } from './DayNightCycle';
import { GROWTH_STAGE_LABELS, GameState, growthProgressFor, growthScaleFor, growthStageFor } from './GameState';
import { SaveSystem } from './SaveSystem';
import { loadPreferences, savePreferences, SCENE_BRIGHTNESS_RANGE } from './Preferences';
import type { AmbiencePresetId, Preferences } from './Preferences';
import type { FoodPelletState, GameIntent, GameSnapshot } from './types';
import { CameraRig } from '../systems/CameraRig';
import { DecorPlacement } from '../systems/DecorPlacement';
import { Hud } from '../ui/Hud';
import { createSeededRandom } from '../utils/random';

const INITIAL_SEED = 20261128;
const AUTOSAVE_INTERVAL = 10;
const DAY_BACKGROUND = new THREE.Color('#26332f');
const NIGHT_BACKGROUND = new THREE.Color('#142427');
const NIGHT_KEY = new THREE.Color('#8fb7d8');
const TWILIGHT_KEY = new THREE.Color('#ffc58e');
const DAY_SKY = new THREE.Color('#eaf3e9');
const NIGHT_SKY = new THREE.Color('#7f9caf');
const DAY_GROUND = new THREE.Color('#3d4a40');
const NIGHT_GROUND = new THREE.Color('#1e2c2f');
const NIGHT_FILL = new THREE.Color('#5b7f92');
function skyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  const gradient = context.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#182123');
  gradient.addColorStop(0.35, '#26322e');
  gradient.addColorStop(0.52, '#3a4741');
  gradient.addColorStop(0.66, '#445049');
  gradient.addColorStop(1, '#222b27');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1024, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const DAY_SPOT = new THREE.Color('#d8f0df');
const NIGHT_SPOT = new THREE.Color('#7fa9c4');

interface AmbienceProfile {
  label: string;
  exposure: number;
  environment: number;
  keyColor: THREE.Color;
  fillColor: THREE.Color;
  saturation: number;
  vignetteScale: number;
}

/** Player-facing mood presets: they bias exposure, key/fill tint and grade. */
const AMBIENCE_PROFILES: Record<AmbiencePresetId, AmbienceProfile> = {
  cozy: {
    label: '温馨暖光', exposure: 1.0, environment: 1.0,
    keyColor: new THREE.Color('#ffe4bc'), fillColor: new THREE.Color('#a9cbd2'),
    saturation: 0.02, vignetteScale: 0.8,
  },
  fresh: {
    label: '清爽日光', exposure: 1.08, environment: 1.12,
    keyColor: new THREE.Color('#fff4dc'), fillColor: new THREE.Color('#bcdde6'),
    saturation: 0.01, vignetteScale: 0.7,
  },
  calm: {
    label: '静谧夜色', exposure: 0.95, environment: 0.92,
    keyColor: new THREE.Color('#d5e4ef'), fillColor: new THREE.Color('#8fb3c4'),
    saturation: -0.02, vignetteScale: 1.0,
  },
};

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline: RenderPipeline;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly state: GameState;
  private readonly saveSystem = new SaveSystem();
  private readonly audio = new GameAudio();
  private readonly preferences: Preferences = loadPreferences();
  private environmentTarget!: THREE.WebGLRenderTarget;
  private world!: AquariumWorld;
  private decorField!: DecorField;
  private assets!: AquariumAssets;
  private readonly foodPellets = new FoodPellets();
  private readonly fish: Fish[] = [];
  private cameraRig!: CameraRig;
  private hud!: Hud;
  private input!: InputController;
  private placement!: DecorPlacement;
  private loop!: Loop;
  private readonly reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly pelletPosition = new THREE.Vector3();
  private readonly targetedFood = new Set<string>();
  private readonly schoolMembers = new Map<FishSpeciesId, Fish[]>();
  private rng = createSeededRandom(INITIAL_SEED);
  private simulationSeed = INITIAL_SEED;
  private keyLight: THREE.DirectionalLight | null = null;
  private hemisphereLight: THREE.HemisphereLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;
  private bounceLight: THREE.DirectionalLight | null = null;
  private aquariumLight: THREE.SpotLight | null = null;
  private lampLight: THREE.SpotLight | null = null;
  private currentDayNight: DayNightState | null = null;
  private frame = 0;
  private hudAccumulator = 0;
  private autosaveAccumulator = 0;
  private screenshotPaused = false;
  private reducedMotion = false;
  private lastDeltaSeconds = 0;
  private qualityId: QualityPresetId = 'high';
  private qualityPreset: QualityPreset = getQualityPreset('high');
  private decorOpen = false;
  private selectedDecorId: string | null = null;
  private activeDecorTool: DecorKind | null = null;
  private managementOpen = false;
  private collectionOpen = false;
  private photoMode = false;
  private capturing = false;
  private photoCaptureVersion = 0;
  private observedEventId: string | null = null;
  private readonly loadingStartedAt = performance.now();
  private initialized = false;
  private ready = false;
  private disposed = false;
  private currentAmbienceId: AmbienceId | null = null;
  private audioPaused = false;
  private lastGulpSoundAt = Number.NEGATIVE_INFINITY;
  private settingsOpen = false;
  private observedResting = new Set<string>();
  private tutorialOpen = false;
  private musicStarted = false;
  private lampOn = true;
  private lampBrightness = 0.8;
  private sceneBrightness = 1;
  private ambience: AmbiencePresetId = 'cozy';
  private gradeBiasAmbience: AmbiencePresetId | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onLoadingProgress: (percent: number, phase: string) => void,
  ) {
    this.renderer = createRenderer(canvas);
    this.renderer.transmissionResolutionScale = 0.5;
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera);
    this.qualityId = this.preferences.quality;
    this.qualityPreset = getQualityPreset(this.qualityId);
    this.pipeline.applyPreset(this.qualityPreset);
    this.reducedMotion = this.reducedMotionQuery.matches || this.preferences.reducedMotion;
    this.scene.background = skyTexture();
    this.scene.fog = new THREE.Fog('#1d2a28', 26, 56);
    const save = this.saveSystem.load();
    this.state = new GameState(save);
    if (save) {
      this.state.applyOfflineProgress(Math.max(0, (Date.now() - save.savedAt) / 1000));
    }
    this.audio.setMasterVolume(this.preferences.audio.master);
    this.audio.setGroupVolume('ambience', this.preferences.audio.ambience);
    this.audio.setGroupVolume('music', this.preferences.audio.music);
    this.audio.setGroupVolume('sfx', this.preferences.audio.sfx);
    this.audio.setMuted(this.preferences.audio.muted);
    this.lampOn = this.preferences.lamp.on;
    this.lampBrightness = this.preferences.lamp.brightness;
    this.sceneBrightness = this.preferences.scene.brightness;
    this.ambience = this.preferences.scene.ambience;
    this.onLoadingProgress(8, '正在初始化水族箱…');
  }

  async start(): Promise<void> {
    if (this.disposed || !await this.waitForPaint()) return;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.48;
    room.dispose();
    pmrem.dispose();
    this.assets = new AquariumAssets();
    this.decorField = new DecorField(this.assets);
    this.onLoadingProgress(30, '正在构建玻璃、水体与底砂…');
    if (!await this.waitForPaint()) return;

    this.createLighting();
    this.world = new AquariumWorld(this.state.activeTank, this.assets);
    this.world.setSubstrate(this.state.getSnapshot().substrate);
    this.world.setLampOn(this.lampOn);
    this.world.setLampBrightness(this.lampBrightness);
    this.applyQualitySettings();
    this.scene.add(this.world.group, this.decorField.group, this.foodPellets.group);
    this.syncDecor();
    this.syncFish();
    this.applyReducedMotion(this.reducedMotion);
    this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    this.onLoadingProgress(68, '正在布置水草与鱼儿…');
    if (!await this.waitForPaint()) return;

    this.cameraRig = new CameraRig(this.camera, this.canvas, this.state.activeTank);
    this.hud = new Hud((intent) => this.handleIntent(intent));
    this.input = new InputController((intent) => this.handleIntent(intent));
    this.placement = new DecorPlacement(
      this.canvas,
      this.camera,
      this.state.activeTank,
      this.decorField,
      (intent) => this.handleIntent(intent),
      (kind, x, z, rotation, excludedId) => this.state.placementIssue(kind, x, z, rotation, excludedId),
    );
    this.loop = new Loop(
      (delta) => this.update(delta),
      () => this.render(),
    );
    resizeRenderer(this.renderer, this.camera, this.qualityPreset.maxDpr);
    this.pipeline.setSize();
    this.hud.setDecorState(false, null, null);
    this.hud.update(this.state.getSnapshot());
    this.syncSettings();
    if (this.state.getSnapshot().offlineSeconds > 1) {
      const minutes = Math.floor(this.state.getSnapshot().offlineSeconds / 60);
      this.hud.showFeedback(`欢迎回来，已结算 ${minutes} 分钟离线成长（最多 30 分钟）。`);
    }
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    this.installTestHooks();
    this.observedEventId = this.state.getSnapshot().collection.events.at(-1)?.id ?? null;
    this.initialized = true;
    this.publishDiagnostics();
    this.onLoadingProgress(88, '正在绘制首帧…');

    this.render();
    this.loop.start();
    if (!await this.waitForPaint()) return;
    this.onLoadingProgress(94, '正在完成鱼儿与光影…');
    if (!await this.waitForPaint()) return;
    this.onLoadingProgress(100, '水景已就绪');
    const remainingLoadingTime = Math.max(180, 480 - (performance.now() - this.loadingStartedAt));
    await new Promise<void>((resolve) => window.setTimeout(resolve, remainingLoadingTime));
    if (this.disposed) return;
    this.ready = true;
    this.hud.setReady();
    if (!this.preferences.tutorialCompleted) this.setTutorialOpen(true);
    this.publishDiagnostics();
  }

  dispose(): void {
    this.disposed = true;
    if (this.initialized) this.save();
    this.loop?.stop();
    this.audio.dispose();
    this.input?.dispose();
    this.placement?.dispose();
    this.hud?.dispose();
    this.cameraRig?.dispose();
    this.reducedMotionQuery.removeEventListener('change', this.onReducedMotionChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    this.keyLight?.shadow.dispose();
    for (const entity of this.fish) entity.dispose();
    this.foodPellets.dispose();
    this.decorField?.dispose();
    this.world?.dispose();
    this.assets?.dispose();
    this.environmentTarget?.dispose();
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  private async waitForPaint(): Promise<boolean> {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return !this.disposed;
  }

  private update(deltaSeconds: number): void {
    this.frame += 1;
    this.lastDeltaSeconds = deltaSeconds;
    this.simulate(deltaSeconds);

    if (resizeRenderer(this.renderer, this.camera, this.qualityPreset.maxDpr)) this.pipeline.setSize();
    this.cameraRig.update();
    this.world.updateBackdrop(this.camera.position);

    this.hudAccumulator += deltaSeconds;
    if (this.hudAccumulator >= 0.2) {
      this.hud.update(this.state.getSnapshot());
      this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
      this.hudAccumulator = 0;
    }

    this.autosaveAccumulator += deltaSeconds;
    if (this.autosaveAccumulator >= AUTOSAVE_INTERVAL) {
      this.save();
      this.autosaveAccumulator = 0;
    }

    this.publishDiagnostics();
  }

  private simulate(deltaSeconds: number): void {
    const paused = this.state.getSnapshot().paused || this.screenshotPaused || this.photoMode;
    if (!paused) {
      this.state.advance(deltaSeconds);
      this.state.updateFood(deltaSeconds);
    }

    const snapshot = this.state.getSnapshot();
    const dayNight = getDayNightState(snapshot.elapsedSeconds);
    this.currentDayNight = dayNight;
    this.applyDayNight(dayNight);

    const animationDelta = paused || this.reducedMotion ? 0 : deltaSeconds;
    const animationElapsed = this.reducedMotion ? 0 : this.state.getSnapshot().elapsedSeconds;
    this.world.update(animationElapsed);
    this.decorField.update(animationElapsed);

    this.schoolMembers.clear();
    for (const entity of this.fish) {
      const fishState = snapshot.fish.find((fish) => fish.id === entity.fishId);
      if (!fishState || FISH_SPECIES[fishState.speciesId].behavior !== 'schooling') continue;
      const members = this.schoolMembers.get(fishState.speciesId) ?? [];
      members.push(entity);
      this.schoolMembers.set(fishState.speciesId, members);
    }

    this.targetedFood.clear();
    for (const entity of this.fish) {
      const fishState = snapshot.fish.find((fish) => fish.id === entity.fishId);
      if (!fishState) continue;
      const species = FISH_SPECIES[fishState.speciesId];
      let nearestFood: FoodPelletState | null = null;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const pellet of snapshot.food) {
        if (this.targetedFood.has(pellet.id)) continue;
        this.pelletPosition.set(pellet.x, pellet.y, pellet.z);
        const distance = entity.group.position.distanceToSquared(this.pelletPosition);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestFood = pellet;
        }
      }
      const comfortSpeed = 0.55 + fishState.comfort / 100 * 0.45;
      if (nearestFood) this.targetedFood.add(nearestFood.id);
      const hungerSpeed = fishState.hunger > 85 ? 0.75 : 1;
      const feedingUrgency = THREE.MathUtils.clamp((fishState.hunger - 25) / 75, 0, 1);
      const feedingResponse = nearestFood ? 1.35 + feedingUrgency * 0.35 : 1;
      const dayActivity = 0.72 + dayNight.daylight * 0.28;
      const excitementBoost = 1 + entity.feedingIntensity * 0.65;
      entity.setGrowthScale(growthScaleFor(fishState));
      const schoolNeighbors = species.behavior === 'schooling'
        ? this.schoolMembers.get(fishState.speciesId)
        : undefined;
      const eatenId = this.reducedMotion && !paused && nearestFood
        ? entity.tryConsumeFood(nearestFood, 16) ? nearestFood.id : null
        : entity.update(
          animationDelta,
          animationElapsed,
          species.speed * comfortSpeed * hungerSpeed * feedingResponse * excitementBoost * dayActivity,
          nearestFood ?? undefined,
          schoolNeighbors,
          snapshot.decor,
          dayNight.daylight,
        );
      if (eatenId) {
        this.state.consumeFood(eatenId, fishState.id);
        const now = performance.now();
        if (now - this.lastGulpSoundAt > 180) {
          this.audio.playSfx('fish-gulp');
          this.lastGulpSoundAt = now;
        }
      }
    }
    this.foodPellets.sync(snapshot.food);
    this.observeRestingFish(snapshot);
    this.observeCollectionEvents();
    this.syncAudioPause();
  }

  private render(): void {
    this.pipeline.render(this.lastDeltaSeconds);
  }

  private handleIntent(intent: GameIntent): void {
    this.ensureAudio();
    if (intent.type === 'toggle-management') {
      this.setManagementOpen(!this.managementOpen);
    } else if (intent.type === 'close-management') {
      this.setManagementOpen(false);
    } else if (intent.type === 'toggle-collection') {
      this.setCollectionOpen(!this.collectionOpen);
    } else if (intent.type === 'close-collection') {
      this.setCollectionOpen(false);
    } else if (intent.type === 'set-collection-tab') {
      this.hud.setCollectionTab(intent.tab);
    } else if (intent.type === 'toggle-photo-mode') {
      this.setPhotoMode(!this.photoMode);
    } else if (intent.type === 'close-photo-mode') {
      this.setPhotoMode(false);
    } else if (intent.type === 'capture-photo') {
      void this.capturePhoto();
    } else if (intent.type === 'save-photo') {
      const photo = this.state.addPhoto(intent.image);
      if (photo) {
        this.audio.playSfx('photo-shutter');
        this.save();
        this.hud.showFeedback(`已收藏「${photo.name}」，共 ${this.state.getSnapshot().collection.photos.length} 张。`);
      } else {
        this.hud.showFeedback('照片无法保存，请稍后重试。');
      }
    } else if (intent.type === 'remove-photo') {
      if (this.state.removePhoto(intent.id)) {
        this.save();
        this.hud.showFeedback('已从水景收藏中移除。');
      }
    } else if (intent.type === 'select-tank') {
      this.setPhotoMode(false);
      if (this.state.selectTank(intent.tankId)) {
        this.setDecorOpen(false);
        this.rebuildTankWorld();
        this.syncFish();
        this.syncDecor();
        this.foodPellets.sync(this.state.getSnapshot().food);
        this.cameraRig.setTank(this.state.activeTank);
        this.placement.setTank(this.state.activeTank);
        this.save();
        this.hud.showFeedback(`已切换到${this.state.activeTank.name}，各缸进度独立保存。`);
      }
    } else if (intent.type === 'add-fish') {
      const previousEventId = this.state.getSnapshot().collection.events.at(-1)?.id;
      const result = this.state.addFish(intent.speciesId);
      if (result.ok) {
        this.syncFish();
        this.save();
        const latest = this.state.getSnapshot().collection.events.at(-1);
        if (latest && latest.id !== previousEventId && latest.type === 'discovery') {
          this.hud.showFeedback(`图鉴新记录：${FISH_SPECIES[intent.speciesId].name}。`);
        } else if (latest && latest.id !== previousEventId && latest.type === 'unlock') {
          this.hud.showFeedback(`装饰解锁：${DECOR_DEFINITIONS[latest.decorKind!].name}。`);
        } else {
          this.hud.showFeedback(`已加入一条${FISH_SPECIES[intent.speciesId].name}。`);
        }
      } else {
        this.hud.showFeedback('当前缸体空间不足，请换更大的缸。');
      }
    } else if (intent.type === 'remove-fish') {
      if (this.state.removeFish(intent.id).ok) {
        this.syncFish();
        this.save();
        this.hud.showFeedback('鱼儿已移出，造景与水质保持不变。');
      }
    } else if (intent.type === 'reset-camera') {
      this.cameraRig.reset();
    } else if (intent.type === 'toggle-mute') {
      const muted = !this.audio.getDiagnostics().muted;
      this.audio.setMuted(muted);
      this.preferences.audio.muted = muted;
      savePreferences(this.preferences);
      this.hud.setMuted(muted);
      this.syncSettings();
    } else if (intent.type === 'toggle-lamp') {
      this.lampOn = !this.lampOn;
      this.preferences.lamp.on = this.lampOn;
      savePreferences(this.preferences);
      this.applyDayNight(this.currentDayNight ?? getDayNightState(this.state.getSnapshot().elapsedSeconds));
      this.world.setLampOn(this.lampOn);
      this.hud.setLampOn(this.lampOn);
      this.syncSettings();
    } else if (intent.type === 'set-lamp-brightness') {
      this.lampBrightness = Math.max(0, Math.min(1, intent.value));
      this.preferences.lamp.brightness = this.lampBrightness;
      savePreferences(this.preferences);
      this.applyDayNight(this.currentDayNight ?? getDayNightState(this.state.getSnapshot().elapsedSeconds));
      this.world.setLampBrightness(this.lampBrightness);
      this.hud.setLampBrightness(this.lampBrightness);
      this.syncSettings();
    } else if (intent.type === 'toggle-settings') {
      this.setSettingsOpen(!this.settingsOpen);
    } else if (intent.type === 'close-settings') {
      this.setSettingsOpen(false);
    } else if (intent.type === 'set-volume') {
      const { group, value } = intent;
      this.preferences.audio[group] = Math.max(0, Math.min(1, value));
      if (group === 'master') this.audio.setMasterVolume(this.preferences.audio.master);
      else this.audio.setGroupVolume(group, this.preferences.audio[group]);
      savePreferences(this.preferences);
      this.syncSettings();
    } else if (intent.type === 'set-quality') {
      this.qualityId = intent.quality;
      this.preferences.quality = intent.quality;
      this.applyQualitySettings();
      savePreferences(this.preferences);
      this.syncSettings();
      this.hud.showFeedback(`画质已切换为${this.qualityPreset.name}。`);
    } else if (intent.type === 'set-scene-brightness') {
      this.sceneBrightness = Math.max(
        SCENE_BRIGHTNESS_RANGE.min,
        Math.min(SCENE_BRIGHTNESS_RANGE.max, intent.value),
      );
      this.preferences.scene.brightness = this.sceneBrightness;
      savePreferences(this.preferences);
      this.applyDayNight(this.currentDayNight ?? getDayNightState(this.state.getSnapshot().elapsedSeconds));
      this.syncSettings();
    } else if (intent.type === 'set-ambience') {
      this.ambience = intent.ambience;
      this.preferences.scene.ambience = this.ambience;
      savePreferences(this.preferences);
      this.applyDayNight(this.currentDayNight ?? getDayNightState(this.state.getSnapshot().elapsedSeconds));
      this.syncSettings();
    } else if (intent.type === 'set-reduced-motion') {
      this.preferences.reducedMotion = intent.enabled;
      this.reducedMotion = this.reducedMotionQuery.matches || this.preferences.reducedMotion;
      this.applyReducedMotion(this.reducedMotion);
      savePreferences(this.preferences);
      this.syncSettings();
    } else if (intent.type === 'start-tutorial') {
      this.setTutorialOpen(true);
    } else if (intent.type === 'complete-tutorial') {
      this.preferences.tutorialCompleted = true;
      savePreferences(this.preferences);
      this.setTutorialOpen(false);
    } else if (intent.type === 'close-tutorial') {
      this.setTutorialOpen(false);
    } else if (intent.type === 'toggle-pause') {
      this.state.togglePaused();
      this.hud.update(this.state.getSnapshot());
    } else if (intent.type === 'toggle-ui') {
      this.hud.toggleUi();
    } else if (intent.type === 'feed') {
      const result = this.state.feed(this.rng);
      if (result.ok) {
        this.audio.playSfx('feed-sprinkle');
        this.world.triggerFeeding(this.state.getSnapshot().food);
      }
      this.hud.showFeedback(result.ok ? '已撒下 5 粒饲料，鱼儿正在过来。' : '投喂冷却中，请稍等。');
    } else if (intent.type === 'maintain-filter') {
      const result = this.state.maintainFilter();
      if (result.ok) this.audio.playSfx('filter-start');
      this.hud.showFeedback(result.ok ? '过滤已维护，水质提升 8%。' : '过滤正在恢复，请稍等。');
    } else if (intent.type === 'change-water') {
      const result = this.state.changeWater();
      if (result.ok) this.audio.playSfx('water-pour');
      this.hud.showFeedback(result.ok ? '已完成 25% 换水，水质提升 25%。' : '刚换过水，请稍等。');
    } else if (intent.type === 'toggle-decor') {
      this.setDecorOpen(!this.decorOpen);
    } else if (intent.type === 'select-decor-tool') {
      this.activeDecorTool = intent.kind;
      this.selectedDecorId = null;
      this.placement.setTool(intent.kind);
      this.placement.select(null);
      this.setDecorOpen(true);
      this.syncDecorState();
    } else if (intent.type === 'select-decor') {
      this.selectedDecorId = intent.id;
      this.placement.select(intent.id);
      this.syncDecorState();
    } else if (intent.type === 'place-decor') {
      const result = this.state.addDecor(intent.kind, intent.x, intent.z);
      if (result.ok) {
        const placed = this.state.getSnapshot().decor.at(-1);
        this.selectedDecorId = placed?.id ?? null;
        this.activeDecorTool = null;
        this.placement.setTool(null);
        this.placement.select(this.selectedDecorId);
        this.syncDecor();
        this.audio.playSfx('decor-place');
        this.hud.showFeedback('素材已放置，可继续摆放或拖动调整。');
      } else {
        this.hud.showFeedback(this.placementError(result.reason));
      }
      this.syncDecorState();
    } else if (intent.type === 'move-decor') {
      const result = this.state.moveDecor(intent.id, intent.x, intent.z);
      if (result.ok) this.syncDecor();
      else this.hud.showFeedback(this.placementError(result.reason));
    } else if (intent.type === 'rotate-decor') {
      const result = this.state.rotateDecor(intent.id);
      if (result.ok) this.syncDecor();
      else this.hud.showFeedback(this.placementError(result.reason));
      this.syncDecorState();
    } else if (intent.type === 'remove-decor') {
      if (this.state.removeDecor(intent.id).ok) {
        this.selectedDecorId = null;
        this.placement.select(null);
        this.syncDecor();
        this.hud.showFeedback('素材已移除。');
      }
      this.syncDecorState();
    } else if (intent.type === 'set-substrate') {
      const result = this.state.setSubstrate(intent.kind);
      if (result.ok) {
        this.world.setSubstrate(intent.kind);
        this.save();
        this.hud.showFeedback('底砂已更换。');
      }
    } else if (intent.type === 'undo-decor') {
      const result = this.state.undo();
      if (result.ok) {
        this.syncDecor();
        this.hud.showFeedback('已撤销上一步操作。');
      } else {
        this.hud.showFeedback('没有可撤销的操作。');
      }
    } else if (intent.type === 'redo-decor') {
      const result = this.state.redo();
      if (result.ok) {
        this.syncDecor();
        this.hud.showFeedback('已重做操作。');
      } else {
        this.hud.showFeedback('没有可重做的操作。');
      }
    } else if (intent.type === 'apply-template') {
      const result = this.state.applyTemplate(intent.templateId);
      if (result.ok) {
        this.syncDecor();
        this.world.setSubstrate(this.state.getSnapshot().substrate);
        this.save();
        this.hud.showFeedback('水景模板已应用。');
      } else {
        this.hud.showFeedback('模板无法应用，请检查缸体容量。');
      }
    } else if (intent.type === 'save-layout') {
      const result = this.state.saveLayout(intent.slot);
      if (result.ok) {
        this.save();
        this.hud.showFeedback(`布局已保存到槽位 ${intent.slot + 1}。`);
      }
    } else if (intent.type === 'load-layout') {
      const result = this.state.loadLayout(intent.slot);
      if (result.ok) {
        this.syncDecor();
        this.world.setSubstrate(this.state.getSnapshot().substrate);
        this.save();
        this.hud.showFeedback(`布局已从槽位 ${intent.slot + 1} 加载。`);
      } else {
        this.hud.showFeedback('该槽位没有保存的布局。');
      }
    } else if (intent.type === 'clear-decor') {
      if (this.state.clearDecor().ok) {
        this.syncDecor();
        this.hud.showFeedback('造景已清空。');
      }
    } else if (intent.type === 'close-decor') {
      this.setDecorOpen(false);
    } else if (intent.type === 'reset-game') {
      const previousTankId = this.state.getSnapshot().activeTankId;
      this.state.reset();
      if (previousTankId !== this.state.getSnapshot().activeTankId) {
        this.rebuildTankWorld();
        this.cameraRig.setTank(this.state.activeTank);
        this.placement.setTank(this.state.activeTank);
      }
      this.setManagementOpen(false);
      this.setCollectionOpen(false);
      this.setPhotoMode(false);
      this.resetVisuals();
      this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
      this.setDecorOpen(false);
      this.saveSystem.clear();
      this.save();
      this.hud.showFeedback('已重新开始，水景与养成进度已重置。');
    }
    this.syncAudioPause();
    this.hud.update(this.state.getSnapshot());
    this.publishDiagnostics();
  }

  private ensureAudio(): void {
    void this.audio.unlock().then((unlocked) => {
      if (unlocked) this.syncAudioPause();
    });
  }

  private syncAudioPause(): void {
    const paused = this.state.getSnapshot().paused || this.screenshotPaused || this.photoMode || document.hidden;
    if (paused !== this.audioPaused) {
      this.audioPaused = paused;
      this.audio.setPaused(paused);
    }
    if (!paused && this.audio.getDiagnostics().unlocked) {
      const ambience = this.currentDayNight?.ambience ?? getDayNightState(this.state.getSnapshot().elapsedSeconds).ambience;
      if (this.currentAmbienceId !== ambience) {
        this.currentAmbienceId = ambience;
        this.audio.playAmbience(ambience);
      }
      if (!this.musicStarted) {
        this.musicStarted = true;
        this.audio.playMusic('background-music');
      }
    }
  }

  private setSettingsOpen(open: boolean): void {
    this.settingsOpen = open;
    if (open) {
      this.setCollectionOpen(false);
      this.setPhotoMode(false);
      this.setDecorOpen(false);
      this.setTutorialOpen(false);
    }
    this.hud.setSettingsOpen(open);
  }

  private setTutorialOpen(open: boolean): void {
    this.tutorialOpen = open;
    if (open) {
      this.setSettingsOpen(false);
      this.setManagementOpen(false);
      this.setCollectionOpen(false);
      this.setPhotoMode(false);
    }
    this.hud.setTutorialOpen(open);
  }

  private setManagementOpen(open: boolean): void {
    this.managementOpen = open;
    if (open) {
      this.setCollectionOpen(false);
      this.setPhotoMode(false);
      this.setDecorOpen(false);
      this.setTutorialOpen(false);
    }
    this.hud.setManagementOpen(open);
  }

  private setCollectionOpen(open: boolean): void {
    this.collectionOpen = open;
    if (open) {
      this.setManagementOpen(false);
      this.setPhotoMode(false);
      this.setDecorOpen(false);
    }
    this.hud.setCollectionOpen(open);
  }

  private setPhotoMode(open: boolean): void {
    this.photoMode = open;
    if (!open) this.photoCaptureVersion += 1;
    if (open) {
      this.setManagementOpen(false);
      this.setCollectionOpen(false);
      this.setDecorOpen(false);
    }
    this.hud.setPhotoMode(open);
  }

  private rebuildTankWorld(): void {
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = new AquariumWorld(this.state.activeTank, this.assets);
    this.world.setReducedMotion(this.reducedMotion);
    this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
    this.world.setSubstrate(this.state.getSnapshot().substrate);
    this.world.setLampOn(this.lampOn);
    this.world.setLampBrightness(this.lampBrightness);
    if (this.lampLight) {
      const tankHeight = this.state.activeTank.height;
      this.lampLight.position.set(0, tankHeight + 2, 0);
    }
    this.applyDayNight(getDayNightState(this.state.getSnapshot().elapsedSeconds));
    this.scene.add(this.world.group);
  }

  private syncFish(): void {
    for (const entity of this.fish) {
      this.scene.remove(entity.group);
      entity.dispose();
    }
    this.fish.length = 0;
    for (const fishState of this.state.getSnapshot().fish) {
      const entity = new Fish(FISH_SPECIES[fishState.speciesId], this.state.activeTank, this.rng, fishState.id, this.assets);
      entity.setGrowthScale(growthScaleFor(fishState));
      const compactDetails = window.matchMedia('(pointer: coarse)').matches && this.state.getSnapshot().fish.length > 4;
      entity.setDetailLevel(!compactDetails);
      if (this.reducedMotion) entity.stabilizeVisuals();
      this.fish.push(entity);
      this.scene.add(entity.group);
    }
    this.targetedFood.clear();
  }

  private setDecorOpen(open: boolean): void {
    this.decorOpen = open;
    if (open) {
      this.setCollectionOpen(false);
      this.setPhotoMode(false);
    }
    this.placement.setEditing(open);
    if (!open) {
      this.activeDecorTool = null;
      this.selectedDecorId = null;
      this.placement.setTool(null);
      this.placement.select(null);
    }
    this.syncDecorState();
  }

  private syncDecorState(): void {
    this.hud.setDecorState(this.decorOpen, this.selectedDecorId, this.activeDecorTool);
  }

  private syncDecor(): void {
    this.decorField.sync(this.state.getSnapshot().decor, this.selectedDecorId);
  }

  private placementError(reason: string | undefined): string {
    if (reason === 'bounds') return '超出缸内边界，请换一个位置。';
    if (reason === 'occupied') return '这里与已有素材占地冲突。';
    if (reason === 'locked') return `素材尚未解锁：${DECOR_DEFINITIONS[this.activeDecorTool ?? 'rock'].unlockHint}。`;
    if (reason === 'capacity') return '素材数量已达到上限。';
    return '当前无法完成操作。';
  }

  private async capturePhoto(): Promise<boolean> {
    if (this.capturing || !this.photoMode) return false;
    const captureVersion = ++this.photoCaptureVersion;
    const snapshot = this.state.getSnapshot();
    const metadata = {
      tankId: snapshot.activeTankId,
      waterQuality: snapshot.waterQuality,
      fishCount: snapshot.fish.length,
    };
    this.capturing = true;
    this.hud.setCapturing(true);
    try {
      this.render();
      const blob = await new Promise<Blob | null>((resolve) => {
        this.canvas.toBlob(resolve, 'image/jpeg', 0.86);
      });
      if (!blob) throw new Error('Canvas export failed');
      const image = await this.preparePhoto(blob);
      if (captureVersion !== this.photoCaptureVersion || !this.photoMode) return false;
      const photo = this.state.addPhoto(image, metadata);
      if (!photo) throw new Error('Photo is too large');
      this.audio.playSfx('photo-shutter');
      this.save();
      this.setPhotoMode(false);
      this.setCollectionOpen(true);
      this.hud.setCollectionTab('photos');
      this.hud.showFeedback(`已收藏「${photo.name}」，共 ${this.state.getSnapshot().collection.photos.length} 张。`);
      this.publishDiagnostics();
      return true;
    } catch {
      this.hud.showFeedback('拍照失败，请稍后重试。');
      return false;
    } finally {
      this.capturing = false;
      this.hud.setCapturing(false);
    }
  }

  private async preparePhoto(blob: Blob): Promise<string> {
    const bitmap = await createImageBitmap(blob);
    const output = document.createElement('canvas');
    const context = output.getContext('2d');
    if (!context) {
      bitmap.close();
      throw new Error('Photo canvas unavailable');
    }
    try {
      for (const [maxWidth, quality] of [[960, 0.76], [800, 0.7], [640, 0.64]] as const) {
        const scale = Math.min(1, maxWidth / bitmap.width);
        output.width = Math.max(1, Math.round(bitmap.width * scale));
        output.height = Math.max(1, Math.round(bitmap.height * scale));
        context.drawImage(bitmap, 0, 0, output.width, output.height);
        const image = output.toDataURL('image/jpeg', quality);
        if (image.length <= MAX_PHOTO_IMAGE_LENGTH) return image;
      }
      throw new Error('Photo is too large');
    } finally {
      bitmap.close();
    }
  }

  private observeCollectionEvents(): void {
    const latest = this.state.getSnapshot().collection.events.at(-1);
    if (!latest || latest.id === this.observedEventId) return;
    this.observedEventId = latest.id;
    if (latest.type === 'growth' && latest.speciesId && latest.stage) {
      this.audio.playSfx('growth-chime');
      this.hud.showFeedback(`${FISH_SPECIES[latest.speciesId].name}已成长为${GROWTH_STAGE_LABELS[latest.stage]}。`);
    } else if (latest.type === 'unlock' && latest.decorKind) {
      this.hud.showFeedback(`装饰解锁：${DECOR_DEFINITIONS[latest.decorKind].name}。`);
    } else if (latest.type === 'discovery' && latest.speciesId) {
      this.hud.showFeedback(`图鉴新记录：${FISH_SPECIES[latest.speciesId].name}。`);
    } else if (latest.type === 'achievement' && latest.goalId) {
      const goal = STAGE_GOALS.find((item) => item.id === latest.goalId);
      this.hud.showFeedback(`达成目标：${goal?.title ?? '新目标'}，获得${goal?.reward ?? '奖励'}。`);
    }
  }

  private observeRestingFish(snapshot: GameSnapshot): void {
    for (const entity of this.fish) {
      const fish = snapshot.fish.find((candidate) => candidate.id === entity.fishId);
      if (!fish) continue;
      if (entity.isResting) {
        if (!this.observedResting.has(fish.id)) {
          this.observedResting.add(fish.id);
          this.state.addObservation(`${fish.name} 在${FISH_SPECIES[fish.speciesId].name}的偏好区域安静休憩。`, fish.id, fish.speciesId);
        }
      } else {
        this.observedResting.delete(fish.id);
      }
    }
  }

  private applyQualitySettings(): void {
    this.qualityPreset = getQualityPreset(this.qualityId);
    const preset = this.qualityPreset;
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    for (const light of [this.keyLight, this.lampLight]) {
      if (!light) continue;
      light.castShadow = preset.shadows;
      light.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      light.shadow.map?.dispose();
      light.shadow.map = null;
      light.shadow.needsUpdate = true;
    }
    resizeRenderer(this.renderer, this.camera, preset.maxDpr);
    this.pipeline.setSize();
    this.pipeline.applyPreset(preset);
    this.renderer.toneMappingExposure = preset.exposure;
    this.scene.environmentIntensity = preset.environmentIntensity;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = preset.fogNear;
      this.scene.fog.far = preset.fogFar;
    }
    this.world?.setQuality(preset);
    this.applyDayNight(this.currentDayNight ?? getDayNightState(this.state.getSnapshot().elapsedSeconds));
  }

  private syncSettings(): void {
    this.hud.updateSettings(
      this.preferences.audio,
      this.preferences.lamp,
      { quality: this.qualityId, reducedMotion: this.preferences.reducedMotion },
      { brightness: this.sceneBrightness, ambience: this.ambience },
    );
  }

  private applyDayNight(state: DayNightState): void {
    this.currentDayNight = state;
    const daylight = state.daylight;
    const twilight = state.twilight;
    const profile = AMBIENCE_PROFILES[this.ambience];

    if (this.hemisphereLight) {
      this.hemisphereLight.intensity = 0.5 + daylight * 1.25;
      this.hemisphereLight.color.copy(NIGHT_SKY).lerp(DAY_SKY, daylight);
      this.hemisphereLight.groundColor.copy(NIGHT_GROUND).lerp(DAY_GROUND, daylight);
    }
    if (this.keyLight) {
      this.keyLight.intensity = 0.22 + daylight * 2.8;
      this.keyLight.color.copy(NIGHT_KEY).lerp(profile.keyColor, daylight).lerp(TWILIGHT_KEY, twilight * 0.4);
    }
    if (this.fillLight) {
      this.fillLight.intensity = 0.3 + daylight * 0.85;
      this.fillLight.color.copy(NIGHT_FILL).lerp(profile.fillColor, daylight);
    }
    if (this.bounceLight) {
      this.bounceLight.intensity = 0.3 + daylight * 0.5;
    }
    if (this.aquariumLight) {
      const baseIntensity = 2 + daylight * 8;
      this.aquariumLight.intensity = baseIntensity;
      this.aquariumLight.color.copy(NIGHT_SPOT).lerp(DAY_SPOT, daylight);
    }
    if (this.lampLight) {
      const lampIntensity = this.lampOn ? this.lampBrightness * 90 : 0;
      this.lampLight.intensity = lampIntensity;
    }

    this.scene.backgroundIntensity = 0.5 + daylight * 0.5;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(NIGHT_BACKGROUND).lerp(DAY_BACKGROUND, daylight);
      this.scene.fog.near = this.qualityPreset.fogNear - 4 + daylight * 4;
      this.scene.fog.far = this.qualityPreset.fogFar - 8 + daylight * 8;
    }
    this.renderer.toneMappingExposure =
      this.qualityPreset.exposure * profile.exposure * this.sceneBrightness * (0.94 + daylight * 0.06);
    this.scene.environmentIntensity =
      this.qualityPreset.environmentIntensity * profile.environment * (0.8 + daylight * 0.2);
    if (this.gradeBiasAmbience !== this.ambience) {
      this.gradeBiasAmbience = this.ambience;
      this.pipeline.setGradeBias({
        vignetteScale: profile.vignetteScale,
        saturation: profile.saturation,
        contrast: 1,
      });
    }
    this.world.setDaylight(daylight);
  }

  private createLighting(): void {
    const hemisphere = new THREE.HemisphereLight('#eaf3e9', '#3d4a40', 1.75);
    this.hemisphereLight = hemisphere;
    this.scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight('#ffe8c6', 3.0);
    keyLight.position.set(-4, 9, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.bias = -0.0004;
    this.keyLight = keyLight;
    this.scene.add(keyLight);

    const fill = new THREE.DirectionalLight('#a9cbd2', 1.15);
    fill.position.set(5, 3, -4);
    this.fillLight = fill;
    this.scene.add(fill);

    // Low frontal bounce: lifts the cabinet face and the glass rim so the tank
    // reads as an object standing in a room rather than a cut-out in the dark.
    const bounce = new THREE.DirectionalLight('#dfe6d8', 0.8);
    bounce.position.set(0, 2.2, 7);
    this.bounceLight = bounce;
    this.scene.add(bounce);

    const aquariumLight = new THREE.SpotLight('#d8f0df', 10, 18, 0.68, 0.75, 2);
    aquariumLight.position.set(0, 8, 1);
    aquariumLight.target.position.set(0, 0, 0);
    this.aquariumLight = aquariumLight;
    this.scene.add(aquariumLight, aquariumLight.target);

    const lampLight = new THREE.SpotLight('#fff4d6', 0, 20, 0.95, 0.4, 1.2);
    const tankHeight = this.state.activeTank.height;
    lampLight.position.set(0, tankHeight + 2, 0);
    lampLight.target.position.set(0, 0, 0);
    lampLight.castShadow = true;
    lampLight.shadow.mapSize.set(1024, 1024);
    lampLight.shadow.camera.near = 1;
    lampLight.shadow.camera.far = 25;
    lampLight.shadow.bias = -0.0003;
    this.lampLight = lampLight;
    this.scene.add(lampLight, lampLight.target);
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.simulationSeed = value;
        this.rng = createSeededRandom(value);
      },
      setState: (name: string) => {
        if (!['aquarium-ready', 'paused', 'nano-20-empty', 'gallery-60-full', 'six-species', 'adult-milestones'].includes(name)) {
          throw new Error(`Unknown test state: ${name}`);
        }
        this.screenshotPaused = false;
        this.setTutorialOpen(false);
        this.preferences.tutorialCompleted = true;
        savePreferences(this.preferences);
        this.rng = createSeededRandom(this.simulationSeed);
        const previousTankId = this.state.getSnapshot().activeTankId;
        this.state.reset();
        if (previousTankId !== this.state.getSnapshot().activeTankId) {
          this.rebuildTankWorld();
          this.cameraRig.setTank(this.state.activeTank);
          this.placement.setTank(this.state.activeTank);
        }
        if (['nano-20-empty', 'gallery-60-full', 'six-species', 'adult-milestones'].includes(name)) {
          const tankId = name === 'nano-20-empty' ? 'nano-20' : 'gallery-60';
          this.state.selectTank(tankId);
          this.rebuildTankWorld();
          this.cameraRig.setTank(this.state.activeTank);
          this.placement.setTank(this.state.activeTank);
        }
        if (name === 'gallery-60-full') {
          const speciesIds = ['guppy', 'zebra-danio', 'neon-tetra'] as const;
          for (let index = 0; index < this.state.activeTank.maxFish; index += 1) {
            this.state.addFish(speciesIds[index % speciesIds.length]);
          }
        } else if (name === 'six-species' || name === 'adult-milestones') {
          const speciesIds = Object.keys(FISH_SPECIES) as FishSpeciesId[];
          for (const speciesId of speciesIds) this.state.addFish(speciesId);
          if (name === 'adult-milestones') this.state.advance(660);
        }
        this.setManagementOpen(false);
        this.setCollectionOpen(false);
        this.setPhotoMode(false);
        this.state.setPaused(name === 'paused');
        this.setDecorOpen(false);
        this.resetVisuals();
        this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
        this.hud.update(this.state.getSnapshot());
        this.observedEventId = this.state.getSnapshot().collection.events.at(-1)?.id ?? null;
        this.render();
        this.publishDiagnostics();
        return { state: name };
      },
      advance: (seconds: number) => {
        let remaining = Math.max(0, Math.min(seconds, 1800));
        while (remaining > 0) {
          const step = Math.min(0.05, remaining);
          this.simulate(step);
          remaining -= step;
        }
        this.hud.update(this.state.getSnapshot());
        this.render();
        this.publishDiagnostics();
      },
      selectTank: (tankId: 'nano-20' | 'standard-30' | 'gallery-60') => {
        this.handleIntent({ type: 'select-tank', tankId });
      },
      setWaterQuality: (quality: number) => {
        this.state.setWaterQuality(quality);
        this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
        this.hud.update(this.state.getSnapshot());
        this.publishDiagnostics();
      },
      saveNow: () => {
        this.save();
      },
      capturePhoto: () => this.capturePhoto(),
      projectDecorPoint: (x: number, z: number) => this.placement.projectPoint(x, z),
      setPausedForScreenshot: (paused: boolean) => {
        this.screenshotPaused = paused;
        this.publishDiagnostics();
      },
      setReducedMotion: (enabled: boolean) => {
        this.applyReducedMotion(enabled);
        this.render();
        this.publishDiagnostics();
      },
      hideDebugUi: (hidden: boolean) => {
        this.hud.setCaptureHidden(hidden);
      },
    };
  }

  private readonly onReducedMotionChange = (event: MediaQueryListEvent) => {
    this.applyReducedMotion(event.matches || this.preferences.reducedMotion);
  };

  private applyReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    this.world.setReducedMotion(enabled);
    this.decorField.setReducedMotion(enabled);
    if (enabled) {
      for (const entity of this.fish) {
        entity.stabilizeVisuals();
        entity.clearFeedingResponse();
      }
    }
  }

  private resetVisuals(): void {
    this.syncFish();
    this.foodPellets.sync(this.state.getSnapshot().food);
    this.syncDecor();
    this.cameraRig.reset();
    this.applyDayNight(getDayNightState(this.state.getSnapshot().elapsedSeconds));
    this.syncAudioPause();
  }

  private save(): void {
    const savedAt = Date.now();
    if (this.saveSystem.save(this.state.serialize(savedAt))) {
      this.state.markSaved(savedAt);
    } else {
      this.state.markSaveFailed();
    }
    this.hud.update(this.state.getSnapshot());
    this.publishDiagnostics();
  }

  private readonly onVisibilityChange = () => {
    this.syncAudioPause();
    if (document.visibilityState === 'hidden') this.save();
  };

  private readonly onPageHide = () => {
    this.save();
  };

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const snapshot = this.state.getSnapshot();
    window.__THREE_GAME_DIAGNOSTICS__ = {
      ready: this.ready,
      frame: this.frame,
      elapsed: snapshot.elapsedSeconds,
      paused: snapshot.paused || this.screenshotPaused || this.photoMode,
      reducedMotion: this.reducedMotion,
      quality: this.qualityId,
      post: this.pipeline.diagnostics(),
      dayNight: {
        timeOfDay: this.currentDayNight?.timeOfDay ?? 0,
        clock: this.currentDayNight?.clock ?? '08:00',
        phase: this.currentDayNight?.phase ?? 'day',
        daylight: this.currentDayNight?.daylight ?? 1,
        ambience: this.currentDayNight?.ambience ?? 'planted-tank',
        activeAmbience: this.audio.getDiagnostics().ambienceId,
      },
      lighting: {
        keyIntensity: this.keyLight?.intensity ?? 0,
        hemisphereIntensity: this.hemisphereLight?.intensity ?? 0,
        exposure: this.renderer.toneMappingExposure,
        sceneBrightness: this.sceneBrightness,
        ambience: this.ambience,
      },
      tank: {
        id: snapshot.activeTankId,
        capacityLiters: this.state.activeTank.capacityLiters,
        maxFish: this.state.activeTank.maxFish,
      },
      managementOpen: this.managementOpen,
      settingsOpen: this.settingsOpen,
      tutorialOpen: this.tutorialOpen,
      tutorialCompleted: this.preferences.tutorialCompleted,
      lampOn: this.lampOn,
      lampBrightness: this.lampBrightness,
      collectionOpen: this.collectionOpen,
      photoMode: this.photoMode,
      capturing: this.capturing,
      fishCount: snapshot.fish.length,
      fish: this.fish.map((entity) => {
        const fish = snapshot.fish.find((candidate) => candidate.id === entity.fishId)!;
        return {
          id: fish.id,
          speciesId: fish.speciesId,
          name: fish.name,
          position: {
            x: entity.group.position.x,
            y: entity.group.position.y,
            z: entity.group.position.z,
          },
          velocity: {
            x: entity.velocity.x,
            y: entity.velocity.y,
            z: entity.velocity.z,
          },
          resting: entity.isResting,
          feeding: entity.isFeeding,
          feedingIntensity: entity.feedingIntensity,
          growth: growthProgressFor(fish),
          stage: growthStageFor(fish),
          comfort: fish.comfort,
          hunger: fish.hunger,
          health: fish.health,
          ageSeconds: fish.ageSeconds,
        };
      }),
      foodCount: snapshot.food.length,
      decor: snapshot.decor.map((decor) => ({ ...decor })),
      renderedDecorIds: this.decorField.renderedIds(),
      collection: {
        discoveredSpecies: [...snapshot.collection.discoveredSpecies],
        recordCount: snapshot.collection.records.length,
        eventCount: snapshot.collection.events.length,
        latestEvent: snapshot.collection.events.at(-1) ?? null,
        unlockedDecor: [...snapshot.collection.unlockedDecor],
        photoCount: snapshot.collection.photos.length,
      },
      placement: {
        open: this.decorOpen,
        tool: this.activeDecorTool,
        selectedId: this.selectedDecorId,
      },
      waterQuality: snapshot.waterQuality,
      substrate: snapshot.substrate,
      cooldowns: {
        feed: snapshot.feedCooldown,
        filter: snapshot.filterCooldown,
        waterChange: snapshot.waterChangeCooldown,
      },
      savedAt: snapshot.lastSavedAt,
      saveError: snapshot.saveError,
      offlineSeconds: snapshot.offlineSeconds,
      camera: {
        position: {
          x: this.camera.position.x,
          y: this.camera.position.y,
          z: this.camera.position.z,
        },
      },
      renderer: {
        calls: info.render.calls,
        triangles: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: Math.min(window.devicePixelRatio || 1, this.qualityPreset.maxDpr),
      },
    };
  }
}
