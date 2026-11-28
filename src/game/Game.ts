import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AquariumAssets } from '../assets/AquariumAssets';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { AquariumWorld } from '../entities/AquariumWorld';
import { DecorField } from '../entities/DecorField';
import { Fish } from '../entities/Fish';
import { FoodPellets } from '../entities/FoodPellets';
import { FISH_SPECIES } from './config';
import type { DecorKind } from './config';
import { GameState, growthProgressFor, growthStageFor } from './GameState';
import { SaveSystem } from './SaveSystem';
import type { FoodPelletState, GameIntent } from './types';
import { CameraRig } from '../systems/CameraRig';
import { DecorPlacement } from '../systems/DecorPlacement';
import { Hud } from '../ui/Hud';
import { createSeededRandom } from '../utils/random';

const MAX_DPR = 1.75;
const INITIAL_SEED = 20261128;
const AUTOSAVE_INTERVAL = 10;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly state: GameState;
  private readonly saveSystem = new SaveSystem();
  private readonly assets: AquariumAssets;
  private readonly environmentTarget: THREE.WebGLRenderTarget;
  private world: AquariumWorld;
  private readonly decorField: DecorField;
  private readonly foodPellets = new FoodPellets();
  private readonly fish: Fish[] = [];
  private readonly cameraRig: CameraRig;
  private readonly hud: Hud;
  private readonly input: InputController;
  private readonly placement: DecorPlacement;
  private readonly loop: Loop;
  private readonly reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly pelletPosition = new THREE.Vector3();
  private readonly targetedFood = new Set<string>();
  private rng = createSeededRandom(INITIAL_SEED);
  private simulationSeed = INITIAL_SEED;
  private keyLight: THREE.DirectionalLight | null = null;
  private frame = 0;
  private hudAccumulator = 0;
  private autosaveAccumulator = 0;
  private screenshotPaused = false;
  private reducedMotion = false;
  private decorOpen = false;
  private selectedDecorId: string | null = null;
  private activeDecorTool: DecorKind | null = null;
  private managementOpen = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.transmissionResolutionScale = 0.5;
    this.scene.background = new THREE.Color('#101a19');
    this.scene.fog = new THREE.Fog('#101a19', 24, 46);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.48;
    room.dispose();
    pmrem.dispose();
    this.assets = new AquariumAssets();
    this.decorField = new DecorField(this.assets);

    const save = this.saveSystem.load();
    this.state = new GameState(save);
    if (save) {
      this.state.applyOfflineProgress(Math.max(0, (Date.now() - save.savedAt) / 1000));
    }

    this.createLighting();
    this.world = new AquariumWorld(this.state.activeTank, this.assets);
    this.scene.add(this.world.group, this.decorField.group, this.foodPellets.group);
    this.syncDecor();

    this.syncFish();

    this.applyReducedMotion(this.reducedMotionQuery.matches);
    this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    this.cameraRig = new CameraRig(this.camera, canvas, this.state.activeTank);
    this.hud = new Hud((intent) => this.handleIntent(intent));
    this.input = new InputController((intent) => this.handleIntent(intent));
    this.placement = new DecorPlacement(
      canvas,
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

    resizeRenderer(this.renderer, this.camera, MAX_DPR);
    this.hud.setDecorState(false, null, null);
    this.hud.update(this.state.getSnapshot());
    this.hud.setReady();
    if (save && this.state.getSnapshot().offlineSeconds > 1) {
      const minutes = Math.floor(this.state.getSnapshot().offlineSeconds / 60);
      this.hud.showFeedback(`欢迎回来，已结算 ${minutes} 分钟离线成长（最多 30 分钟）。`);
    }
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    this.installTestHooks();
    this.publishDiagnostics();
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.save();
    this.loop.stop();
    this.input.dispose();
    this.placement.dispose();
    this.hud.dispose();
    this.cameraRig.dispose();
    this.reducedMotionQuery.removeEventListener('change', this.onReducedMotionChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('pagehide', this.onPageHide);
    this.keyLight?.shadow.dispose();
    for (const entity of this.fish) entity.dispose();
    this.foodPellets.dispose();
    this.decorField.dispose();
    this.world.dispose();
    this.assets.dispose();
    this.environmentTarget.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  private update(deltaSeconds: number): void {
    this.frame += 1;
    this.simulate(deltaSeconds);

    resizeRenderer(this.renderer, this.camera, MAX_DPR);
    this.cameraRig.update();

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
    const paused = this.state.getSnapshot().paused || this.screenshotPaused;
    if (!paused) {
      this.state.advance(deltaSeconds);
      this.state.updateFood(deltaSeconds);
    }

    const animationDelta = paused || this.reducedMotion ? 0 : deltaSeconds;
    const animationElapsed = this.reducedMotion ? 0 : this.state.getSnapshot().elapsedSeconds;
    this.world.update(animationElapsed);
    this.decorField.update(animationElapsed);

    const snapshot = this.state.getSnapshot();
    this.targetedFood.clear();
    for (let index = 0; index < this.fish.length; index += 1) {
      const entity = this.fish[index];
      const fishState = snapshot.fish[index];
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
      entity.setGrowthScale(1 + (species.adultScale - 1) * Math.sqrt(growthProgressFor(fishState)));
      const eatenId = this.reducedMotion && !paused && nearestFood
        ? entity.tryConsumeFood(nearestFood, 16) ? nearestFood.id : null
        : entity.update(
          animationDelta,
          animationElapsed,
          species.speed * comfortSpeed * hungerSpeed * (nearestFood ? 1.3 : 1),
          nearestFood ?? undefined,
        );
      if (eatenId) this.state.consumeFood(eatenId, fishState.id);
    }
    this.foodPellets.sync(snapshot.food);
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleIntent(intent: GameIntent): void {
    if (intent.type === 'toggle-management') {
      this.setManagementOpen(!this.managementOpen);
    } else if (intent.type === 'close-management') {
      this.setManagementOpen(false);
    } else if (intent.type === 'select-tank') {
      if (this.state.selectTank(intent.tankId)) {
        this.setDecorOpen(false);
        this.rebuildTankWorld();
        this.syncFish();
        this.foodPellets.sync(this.state.getSnapshot().food);
        this.cameraRig.setTank(this.state.activeTank);
        this.placement.setTank(this.state.activeTank);
        this.save();
        this.hud.showFeedback(`已切换到${this.state.activeTank.name}，各缸进度独立保存。`);
      }
    } else if (intent.type === 'add-fish') {
      const result = this.state.addFish(intent.speciesId);
      if (result.ok) {
        this.syncFish();
        this.save();
        this.hud.showFeedback(`已加入一条${FISH_SPECIES[intent.speciesId].name}。`);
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
    } else if (intent.type === 'toggle-pause') {
      this.state.togglePaused();
      this.hud.update(this.state.getSnapshot());
    } else if (intent.type === 'toggle-ui') {
      this.hud.toggleUi();
    } else if (intent.type === 'feed') {
      const result = this.state.feed(this.rng);
      this.hud.showFeedback(result.ok ? '已撒下 5 粒饲料，鱼儿正在过来。' : '投喂冷却中，请稍等。');
    } else if (intent.type === 'maintain-filter') {
      const result = this.state.maintainFilter();
      this.hud.showFeedback(result.ok ? '过滤已维护，水质提升 8%。' : '过滤正在恢复，请稍等。');
    } else if (intent.type === 'change-water') {
      const result = this.state.changeWater();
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
      this.resetVisuals();
      this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
      this.setDecorOpen(false);
      this.saveSystem.clear();
      this.save();
      this.hud.showFeedback('已重新开始，水景与养成进度已重置。');
    }
    this.hud.update(this.state.getSnapshot());
    this.publishDiagnostics();
  }

  private setManagementOpen(open: boolean): void {
    this.managementOpen = open;
    if (open) this.setDecorOpen(false);
    this.hud.setManagementOpen(open);
  }

  private rebuildTankWorld(): void {
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = new AquariumWorld(this.state.activeTank, this.assets);
    this.world.setReducedMotion(this.reducedMotion);
    this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
    this.scene.add(this.world.group);
  }

  private syncFish(): void {
    for (const entity of this.fish) {
      this.scene.remove(entity.group);
      entity.dispose();
    }
    this.fish.length = 0;
    for (const fishState of this.state.getSnapshot().fish) {
      const entity = new Fish(FISH_SPECIES[fishState.speciesId], this.state.activeTank, this.rng, this.assets);
      entity.setGrowthScale(1 + (FISH_SPECIES[fishState.speciesId].adultScale - 1) * Math.sqrt(growthProgressFor(fishState)));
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
    if (reason === 'capacity') return '素材数量已达到上限。';
    return '当前无法完成操作。';
  }

  private createLighting(): void {
    const hemisphere = new THREE.HemisphereLight('#dceade', '#26332c', 1.55);
    this.scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight('#fff0d2', 2.8);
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

    const fill = new THREE.DirectionalLight('#9fcac5', 0.75);
    fill.position.set(5, 3, -4);
    this.scene.add(fill);

    const aquariumLight = new THREE.SpotLight('#d8f0df', 34, 18, 0.68, 0.75, 2);
    aquariumLight.position.set(0, 8, 1);
    aquariumLight.target.position.set(0, 0, 0);
    this.scene.add(aquariumLight, aquariumLight.target);
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.simulationSeed = value;
        this.rng = createSeededRandom(value);
      },
      setState: (name: string) => {
        if (!['aquarium-ready', 'paused', 'nano-20-empty', 'gallery-60-full'].includes(name)) {
          throw new Error(`Unknown test state: ${name}`);
        }
        this.screenshotPaused = false;
        this.rng = createSeededRandom(this.simulationSeed);
        const previousTankId = this.state.getSnapshot().activeTankId;
        this.state.reset();
        if (previousTankId !== this.state.getSnapshot().activeTankId) {
          this.rebuildTankWorld();
          this.cameraRig.setTank(this.state.activeTank);
          this.placement.setTank(this.state.activeTank);
        }
        if (name === 'nano-20-empty' || name === 'gallery-60-full') {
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
        }
        this.setManagementOpen(false);
        this.state.setPaused(name === 'paused');
        this.setDecorOpen(false);
        this.resetVisuals();
        this.world.setWaterQuality(this.state.getSnapshot().waterQuality);
        this.hud.update(this.state.getSnapshot());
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
    this.applyReducedMotion(event.matches);
  };

  private applyReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    this.world.setReducedMotion(enabled);
    this.decorField.setReducedMotion(enabled);
    if (enabled) {
      for (const entity of this.fish) entity.stabilizeVisuals();
    }
  }

  private resetVisuals(): void {
    this.syncFish();
    this.foodPellets.sync(this.state.getSnapshot().food);
    this.syncDecor();
    this.cameraRig.reset();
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
    if (document.visibilityState === 'hidden') this.save();
  };

  private readonly onPageHide = () => {
    this.save();
  };

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const snapshot = this.state.getSnapshot();
    window.__THREE_GAME_DIAGNOSTICS__ = {
      ready: true,
      frame: this.frame,
      elapsed: snapshot.elapsedSeconds,
      paused: snapshot.paused || this.screenshotPaused,
      reducedMotion: this.reducedMotion,
      tank: {
        id: snapshot.activeTankId,
        capacityLiters: this.state.activeTank.capacityLiters,
        maxFish: this.state.activeTank.maxFish,
      },
      managementOpen: this.managementOpen,
      fishCount: snapshot.fish.length,
      fish: this.fish.map((entity, index) => ({
        id: snapshot.fish[index].id,
        position: {
          x: entity.group.position.x,
          y: entity.group.position.y,
          z: entity.group.position.z,
        },
        growth: growthProgressFor(snapshot.fish[index]),
        stage: growthStageFor(snapshot.fish[index]),
        comfort: snapshot.fish[index].comfort,
        hunger: snapshot.fish[index].hunger,
      })),
      foodCount: snapshot.food.length,
      decor: snapshot.decor.map((decor) => ({ ...decor })),
      placement: {
        open: this.decorOpen,
        tool: this.activeDecorTool,
        selectedId: this.selectedDecorId,
      },
      waterQuality: snapshot.waterQuality,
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
        dpr: Math.min(window.devicePixelRatio || 1, MAX_DPR),
      },
    };
  }
}
