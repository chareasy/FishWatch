import * as THREE from 'three';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { AquariumWorld } from '../entities/AquariumWorld';
import { Fish } from '../entities/Fish';
import { FISH_SPECIES } from '../game/config';
import { GameState } from '../game/GameState';
import type { GameIntent } from '../game/types';
import { CameraRig } from '../systems/CameraRig';
import { Hud } from '../ui/Hud';
import { createSeededRandom } from '../utils/random';

const MAX_DPR = 1.75;
const INITIAL_SEED = 20261128;

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  private readonly state = new GameState();
  private readonly world: AquariumWorld;
  private readonly fish: Fish[] = [];
  private readonly cameraRig: CameraRig;
  private readonly hud: Hud;
  private readonly input: InputController;
  private readonly loop: Loop;
  private readonly reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private rng = createSeededRandom(INITIAL_SEED);
  private keyLight: THREE.DirectionalLight | null = null;
  private frame = 0;
  private hudAccumulator = 0;
  private screenshotPaused = false;
  private reducedMotion = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.transmissionResolutionScale = 0.5;
    this.scene.background = new THREE.Color('#101a19');
    this.scene.fog = new THREE.Fog('#101a19', 15, 34);

    this.createLighting();
    this.world = new AquariumWorld(this.state.activeTank);
    this.scene.add(this.world.group);

    for (const fishState of this.state.getSnapshot().fish) {
      const entity = new Fish(FISH_SPECIES[fishState.speciesId], this.state.activeTank, this.rng);
      this.fish.push(entity);
      this.scene.add(entity.group);
    }

    this.applyReducedMotion(this.reducedMotionQuery.matches);
    this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    this.cameraRig = new CameraRig(this.camera, canvas, this.state.activeTank);
    this.hud = new Hud((intent) => this.handleIntent(intent));
    this.input = new InputController((intent) => this.handleIntent(intent));
    this.loop = new Loop(
      (delta) => this.update(delta),
      () => this.render(),
    );

    resizeRenderer(this.renderer, this.camera, MAX_DPR);
    this.hud.update(this.state.getSnapshot());
    this.hud.setReady();
    this.installTestHooks();
    this.publishDiagnostics();
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    this.input.dispose();
    this.hud.dispose();
    this.cameraRig.dispose();
    this.reducedMotionQuery.removeEventListener('change', this.onReducedMotionChange);
    this.keyLight?.shadow.dispose();
    for (const entity of this.fish) entity.dispose();
    this.world.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  private update(deltaSeconds: number): void {
    this.frame += 1;
    const paused = this.state.getSnapshot().paused || this.screenshotPaused;

    if (!paused) {
      this.state.advance(deltaSeconds);
    }

    const animationDelta = paused || this.reducedMotion ? 0 : deltaSeconds;
    const animationElapsed = this.reducedMotion ? 0 : this.state.getSnapshot().elapsedSeconds;
    this.world.update(animationElapsed);
    for (const entity of this.fish) {
      entity.update(animationDelta, animationElapsed, FISH_SPECIES[this.speciesFor(entity)].speed);
    }

    resizeRenderer(this.renderer, this.camera, MAX_DPR);
    this.cameraRig.update();

    this.hudAccumulator += deltaSeconds;
    if (this.hudAccumulator >= 0.2) {
      this.hud.update(this.state.getSnapshot());
      this.hudAccumulator = 0;
    }

    this.publishDiagnostics();
  }

  private render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private handleIntent(intent: GameIntent): void {
    if (intent.type === 'reset-camera') {
      this.cameraRig.reset();
    } else if (intent.type === 'toggle-pause') {
      this.state.togglePaused();
      this.hud.update(this.state.getSnapshot());
    } else {
      this.hud.toggleUi();
    }
    this.publishDiagnostics();
  }

  private createLighting(): void {
    const hemisphere = new THREE.HemisphereLight('#dceade', '#26332c', 1.55);
    this.scene.add(hemisphere);

    const keyLight = new THREE.DirectionalLight('#fff0d2', 3.1);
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

    const aquariumLight = new THREE.SpotLight('#d8f0df', 42, 18, 0.68, 0.75, 2);
    aquariumLight.position.set(0, 8, 1);
    aquariumLight.target.position.set(0, 0, 0);
    this.scene.add(aquariumLight, aquariumLight.target);
  }

  private speciesFor(entity: Fish) {
    return this.state.getSnapshot().fish[this.fish.indexOf(entity)].speciesId;
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.rng = createSeededRandom(value);
      },
      setState: (name: string) => {
        if (name !== 'aquarium-ready' && name !== 'paused') {
          throw new Error(`Unknown test state: ${name}`);
        }
        this.screenshotPaused = false;
        this.state.reset();
        this.state.setPaused(name === 'paused');
        this.resetVisuals();
        this.hud.update(this.state.getSnapshot());
        this.render();
        this.publishDiagnostics();
        return { state: name };
      },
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
    if (enabled) {
      for (const entity of this.fish) entity.stabilizeVisuals();
    }
  }

  private resetVisuals(): void {
    for (const entity of this.fish) entity.reset(this.rng);
    this.cameraRig.reset();
  }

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
      },
      fishCount: snapshot.fish.length,
      fish: this.fish.map((entity, index) => ({
        id: snapshot.fish[index].id,
        position: {
          x: entity.group.position.x,
          y: entity.group.position.y,
          z: entity.group.position.z,
        },
      })),
      waterQuality: snapshot.waterQuality,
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
