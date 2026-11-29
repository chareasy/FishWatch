import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AquariumAssets } from '../assets/AquariumAssets';
import {
  EFFECT_ASSETS,
  FISH_ASSETS,
  MATERIAL_ASSETS,
  PROP_ASSETS,
  SHOWROOMS,
  TANK_ASSETS,
} from '../assets/AssetCatalog';
import type { EffectId, ShowroomId } from '../assets/AssetCatalog';
import { createDecorAsset } from '../assets/DecorFactory';
import { createAquariumEffect } from '../assets/Effects';
import type { AquariumEffect } from '../assets/Effects';
import { getQualityPreset, QUALITY_PRESETS } from '../assets/QualityPresets';
import type { QualityPresetId } from '../assets/QualityPresets';
import { GameAudio } from '../assets/GameAudio';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { RenderPipeline } from '../core/RenderPipeline';
import { AquariumWorld } from '../entities/AquariumWorld';
import { DecorField } from '../entities/DecorField';
import { Fish } from '../entities/Fish';
import { FISH_SPECIES, TANKS } from '../game/config';
import type { FishSpeciesId, TankId } from '../game/config';
import type { DecorPlacementState } from '../game/types';
import { createSeededRandom } from '../utils/random';
import { disposeObject3D } from '../utils/dispose';

interface ShowroomItem {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

interface ShowroomDiagnostics {
  ready: boolean;
  showroom: ShowroomId;
  selectedId: string;
  frame: number;
  elapsed: number;
  paused: boolean;
  reducedMotion: boolean;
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
  audio: ReturnType<GameAudio['getDiagnostics']>;
}

interface ShowroomTestHooks {
  select(id: string): { state: string };
  setPausedForScreenshot(paused: boolean): void;
  setReducedMotion(enabled: boolean): void;
}

declare global {
  interface Window {
    __THREE_SHOWROOM_DIAGNOSTICS__?: ShowroomDiagnostics;
    __THREE_SHOWROOM_TEST_HOOKS__?: ShowroomTestHooks;
  }
}

export class Showroom {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pipeline: RenderPipeline;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
  private readonly controls: OrbitControls;
  private readonly content = new THREE.Group();
  private readonly selectable = new Map<string, THREE.Object3D>();
  private readonly defaultCameraPosition = new THREE.Vector3();
  private readonly defaultTarget = new THREE.Vector3(0, 1, 0);
  private readonly reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly audio = new GameAudio();
  private assets!: AquariumAssets;
  private environmentTarget!: THREE.WebGLRenderTarget;
  private keyLight!: THREE.DirectionalLight;
  private platform!: THREE.Mesh;
  private selectionHalo!: THREE.Mesh;
  private world: AquariumWorld | null = null;
  private decorField: DecorField | null = null;
  private fish: Fish[] = [];
  private effect: AquariumEffect | null = null;
  private cleanupContent: (() => void) | null = null;
  private contentOwnsMaterials = false;
  private loop!: Loop;
  private shell: HTMLElement | null = null;
  private selectedId = '';
  private frame = 0;
  private elapsed = 0;
  private paused = false;
  private reducedMotion = false;
  private ambienceOn = false;
  private ambiencePending = false;
  private initialized = false;
  private ready = false;
  private disposed = false;
  private rng = createSeededRandom(20261128);

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly showroomId: ShowroomId,
    private readonly onLoadingProgress: (percent: number, phase: string) => void,
  ) {
    this.renderer = createRenderer(canvas);
    this.renderer.transmissionResolutionScale = 0.5;
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera);
    this.pipeline.applyPreset(getQualityPreset('high'));
    this.scene.background = new THREE.Color('#0c1614');
    this.scene.fog = new THREE.Fog('#0c1614', 24, 46);
    this.scene.add(this.content);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.autoRotate = !this.reducedMotionQuery.matches;
    this.controls.autoRotateSpeed = 0.42;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 24;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.reducedMotion = this.reducedMotionQuery.matches;
    this.onLoadingProgress(8, '正在打开展厅…');
  }

  async start(): Promise<void> {
    if (this.disposed || !await this.waitForPaint()) return;
    this.createInterface();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environmentTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environmentTarget.texture;
    this.scene.environmentIntensity = 0.52;
    room.dispose();
    pmrem.dispose();
    this.assets = new AquariumAssets();
    this.createLighting();
    this.createStage();
    this.onLoadingProgress(34, '正在准备材质与模型…');
    if (!await this.waitForPaint()) return;

    this.buildCurrent();
    this.renderList();
    this.updateDetails();
    this.resize();
    this.resetView();
    this.onLoadingProgress(72, '正在布置展厅灯光…');
    if (!await this.waitForPaint()) return;

    this.loop = new Loop((delta) => this.update(delta), () => this.render());
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.reducedMotionQuery.addEventListener('change', this.onReducedMotionChange);
    this.installTestHooks();
    this.initialized = true;
    this.render();
    this.loop.start();
    this.publishDiagnostics();
    this.onLoadingProgress(90, '正在绘制首帧…');
    if (!await this.waitForPaint()) return;
    this.onLoadingProgress(100, '展厅已就绪');
    await new Promise<void>((resolve) => window.setTimeout(resolve, 180));
    if (this.disposed) return;
    this.ready = true;
    document.querySelector<HTMLElement>('#app')!.dataset.ready = 'true';
    document.querySelector<HTMLElement>('#loading-state')!.hidden = true;
    this.publishDiagnostics();
  }

  dispose(): void {
    this.disposed = true;
    this.loop?.stop();
    this.controls.dispose();
    this.audio.dispose();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.reducedMotionQuery.removeEventListener('change', this.onReducedMotionChange);
    this.clearContent();
    this.platform?.geometry.dispose();
    this.selectionHalo?.geometry.dispose();
    (this.selectionHalo?.material as THREE.Material | undefined)?.dispose();
    this.assets?.dispose();
    this.environmentTarget?.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.shell?.remove();
    document.body.classList.remove('showroom-mode');
    window.__THREE_SHOWROOM_DIAGNOSTICS__ = undefined;
    window.__THREE_SHOWROOM_TEST_HOOKS__ = undefined;
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }

  private async waitForPaint(): Promise<boolean> {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return !this.disposed;
  }

  private createLighting(): void {
    const hemisphere = new THREE.HemisphereLight('#cfe3d2', '#17201c', 1.45);
    this.scene.add(hemisphere);
    this.keyLight = new THREE.DirectionalLight('#fff1cf', 3.2);
    this.keyLight.position.set(4.5, 7.5, 5.5);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -7;
    this.keyLight.shadow.camera.right = 7;
    this.keyLight.shadow.camera.top = 7;
    this.keyLight.shadow.camera.bottom = -7;
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 24;
    this.keyLight.shadow.bias = -0.0004;
    this.scene.add(this.keyLight);
    const fill = new THREE.DirectionalLight('#8bbdb2', 1.25);
    fill.position.set(-5, 3.5, 2);
    this.scene.add(fill);
    const rim = new THREE.PointLight('#b8d9a6', 18, 18, 2);
    rim.position.set(0, 4.5, -4.5);
    this.scene.add(rim);
  }

  private createStage(): void {
    this.platform = new THREE.Mesh(
      new THREE.CylinderGeometry(4.9, 5.05, 0.18, 72),
      this.assets.basalt,
    );
    this.platform.position.y = -0.09;
    this.platform.receiveShadow = true;
    this.scene.add(this.platform);
    this.selectionHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.78, 48),
      new THREE.MeshBasicMaterial({
        color: '#b9d6a5', transparent: true, opacity: 0.72,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.selectionHalo.rotation.x = -Math.PI / 2;
    this.selectionHalo.position.y = 0.025;
    this.selectionHalo.visible = false;
    this.scene.add(this.selectionHalo);
  }

  private get definition() {
    return SHOWROOMS.find((item) => item.id === this.showroomId)!;
  }

  private get items(): ShowroomItem[] {
    if (this.showroomId === 'mats') return MATERIAL_ASSETS;
    if (this.showroomId === 'props') return PROP_ASSETS;
    if (this.showroomId === 'fx') return EFFECT_ASSETS;
    if (this.showroomId === 'render') return QUALITY_PRESETS;
    if (this.showroomId === 'fish') return FISH_ASSETS;
    return TANK_ASSETS;
  }

  private createInterface(): void {
    document.body.classList.add('showroom-mode');
    const shell = document.createElement('div');
    shell.className = 'showroom-shell';
    shell.innerHTML = `
      <header class="showroom-header">
        <a class="showroom-brand" href="/" aria-label="返回 FishWatch2 游戏">
          <span class="showroom-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none"><path d="M6 16c4-7 12-9 19-4-5 8-13 10-19 4Z" stroke="currentColor" stroke-width="1.6"/><path d="m7 16-4-5v10l4-5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="21" cy="14" r="1.2" fill="currentColor"/></svg>
          </span>
          <span><strong>FishWatch2</strong><small>Asset Library</small></span>
        </a>
        <nav class="showroom-nav" aria-label="资产展厅导航">
          ${SHOWROOMS.map((item) => `<a href="?show=${item.id}" class="${item.id === this.showroomId ? 'is-active' : ''}" ${item.id === this.showroomId ? 'aria-current="page"' : ''}>${item.label}</a>`).join('')}
        </nav>
        <a class="showroom-back" href="/">返回游戏 <span aria-hidden="true">↗</span></a>
      </header>
      <main class="showroom-main">
        <aside class="showroom-sidebar" aria-label="${this.definition.title}目录">
          <div class="showroom-intro">
            <span class="eyebrow">${this.definition.eyebrow}</span>
            <h1>${this.definition.title}</h1>
            <p>${this.definition.description}</p>
          </div>
          <div id="showroom-list" class="showroom-list" role="listbox" aria-label="选择资产"></div>
          <div class="showroom-detail">
            <div class="showroom-detail-heading"><strong id="showroom-detail-name"></strong><span id="showroom-detail-index"></span></div>
            <p id="showroom-detail-description"></p>
            <div id="showroom-detail-tags" class="showroom-tags"></div>
          </div>
        </aside>
        <section class="showroom-stage" aria-label="${this.definition.title}实时预览">
          <div class="showroom-stage-meta"><span><i></i> REALTIME 3D</span><span id="showroom-stage-count"></span></div>
          <div class="showroom-stage-title"><span id="showroom-stage-number"></span><h2 id="showroom-stage-name"></h2></div>
          <div class="showroom-stage-actions">
            <button id="showroom-pause" class="showroom-tool" type="button" aria-pressed="false">暂停动画</button>
            <button id="showroom-auto-rotate" class="showroom-tool" type="button" aria-pressed="${!this.reducedMotion}">自动旋转</button>
            <button id="showroom-reset-view" class="showroom-tool" type="button">重置视角</button>
            <button id="showroom-audio" class="showroom-tool" type="button" aria-pressed="false">环境音</button>
            <button id="showroom-sfx" class="showroom-tool" type="button">试听音效</button>
          </div>
        </section>
      </main>
      <footer class="showroom-footer"><span>拖动旋转 · 滚轮或双指缩放</span><span>本地程序化资产 · 无外部依赖</span></footer>
    `;
    document.querySelector('#app')!.append(shell);
    this.shell = shell;
    this.selectedId = this.items[0].id;
    shell.querySelector<HTMLDivElement>('#showroom-list')!.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-asset-id]');
      if (button) this.select(button.dataset.assetId!);
    });
    shell.querySelector<HTMLButtonElement>('#showroom-pause')!.addEventListener('click', () => {
      this.paused = !this.paused;
      this.updateAudioButton();
    });
    shell.querySelector<HTMLButtonElement>('#showroom-auto-rotate')!.addEventListener('click', () => {
      this.controls.autoRotate = !this.controls.autoRotate;
      this.updateAudioButton();
    });
    shell.querySelector<HTMLButtonElement>('#showroom-reset-view')!.addEventListener('click', () => this.resetView());
    shell.querySelector<HTMLButtonElement>('#showroom-audio')!.addEventListener('click', () => {
      if (this.ambiencePending) return;
      if (this.ambienceOn) {
        this.audio.stopAmbience();
        this.ambienceOn = false;
        this.updateAudioButton();
        return;
      }
      this.ambiencePending = true;
      const button = shell.querySelector<HTMLButtonElement>('#showroom-audio')!;
      button.disabled = true;
      void this.audio.unlock().then((unlocked) => {
        if (unlocked && !this.disposed) {
          this.ambienceOn = true;
          this.audio.playAmbience('planted-tank');
        }
      }).finally(() => {
        this.ambiencePending = false;
        if (!this.disposed) {
          button.disabled = false;
          this.updateAudioButton();
        }
      });
    });
    shell.querySelector<HTMLButtonElement>('#showroom-sfx')!.addEventListener('click', () => {
      const cue = this.showroomId === 'props' ? 'decor-place'
        : this.showroomId === 'fx' ? 'bubble-rise'
          : this.showroomId === 'render' ? 'filter-start'
            : this.showroomId === 'fish' ? 'fish-gulp'
              : this.showroomId === 'aquarium' ? 'water-pour' : 'ui-confirm';
      void this.audio.unlock().then((unlocked) => {
        if (unlocked && !this.disposed) this.audio.playSfx(cue);
      });
    });
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
  }

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const hits = raycaster.intersectObjects([...this.selectable.values()], true);
    for (const hit of hits) {
      let object: THREE.Object3D | null = hit.object;
      while (object && !object.userData.assetId) object = object.parent;
      if (object?.userData.assetId) {
        this.select(String(object.userData.assetId));
        break;
      }
    }
  };

  private renderList(): void {
    const list = this.shell?.querySelector<HTMLDivElement>('#showroom-list');
    if (!list) return;
    list.innerHTML = this.items.map((item, index) => `
      <button type="button" role="option" data-asset-id="${item.id}" aria-selected="${item.id === this.selectedId}" class="${item.id === this.selectedId ? 'is-active' : ''}">
        <span class="showroom-list-index">${String(index + 1).padStart(2, '0')}</span>
        <span><strong>${item.name}</strong><small>${item.tags.join(' · ')}</small></span>
      </button>
    `).join('');
    const count = this.shell?.querySelector<HTMLElement>('#showroom-stage-count');
    if (count) count.textContent = `${this.items.length} ASSETS`;
  }

  private updateDetails(): void {
    const index = this.items.findIndex((item) => item.id === this.selectedId);
    const item = this.items[index] ?? this.items[0];
    const setText = (selector: string, value: string) => {
      const element = this.shell?.querySelector<HTMLElement>(selector);
      if (element) element.textContent = value;
    };
    setText('#showroom-detail-name', item.name);
    setText('#showroom-detail-index', `${String(index + 1).padStart(2, '0')} / ${String(this.items.length).padStart(2, '0')}`);
    setText('#showroom-detail-description', item.description);
    setText('#showroom-stage-number', `${String(index + 1).padStart(2, '0')} / ${String(this.items.length).padStart(2, '0')}`);
    setText('#showroom-stage-name', item.name);
    const tags = this.shell?.querySelector<HTMLDivElement>('#showroom-detail-tags');
    if (tags) tags.innerHTML = item.tags.map((tag) => `<span>${tag}</span>`).join('');
    for (const button of this.shell?.querySelectorAll<HTMLButtonElement>('[data-asset-id]') ?? []) {
      const active = button.dataset.assetId === this.selectedId;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    }
    this.updateSelectionHalo();
  }

  private updateAudioButton(): void {
    const pause = this.shell?.querySelector<HTMLButtonElement>('#showroom-pause');
    pause?.setAttribute('aria-pressed', String(this.paused));
    if (pause) pause.textContent = this.paused ? '继续动画' : '暂停动画';
    const auto = this.shell?.querySelector<HTMLButtonElement>('#showroom-auto-rotate');
    auto?.setAttribute('aria-pressed', String(this.controls.autoRotate));
    const audio = this.shell?.querySelector<HTMLButtonElement>('#showroom-audio');
    audio?.setAttribute('aria-pressed', String(this.ambienceOn));
    if (audio) audio.textContent = this.ambienceOn ? '关闭环境音' : '环境音';
  }

  private select(id: string): void {
    if (!this.items.some((item) => item.id === id)) return;
    this.selectedId = id;
    if (this.showroomId !== 'mats' && this.showroomId !== 'props') this.buildCurrent();
    this.updateDetails();
    this.resetView();
    this.publishDiagnostics();
  }

  private buildCurrent(): void {
    this.clearContent();
    this.selectable.clear();
    if (this.showroomId === 'mats') this.buildMaterialWall();
    else if (this.showroomId === 'props') this.buildPropDisplay();
    else if (this.showroomId === 'fx') this.buildEffectDisplay();
    else if (this.showroomId === 'render') this.buildRenderDisplay();
    else if (this.showroomId === 'fish') this.buildFishDisplay();
    else this.buildAquariumDisplay();
    this.frameCamera();
  }

  private clearContent(): void {
    this.cleanupContent?.();
    this.cleanupContent = null;
    if (this.content.children.length > 0) {
      disposeObject3D(this.content, this.contentOwnsMaterials);
      this.content.clear();
    }
    this.contentOwnsMaterials = false;
    this.world = null;
    this.decorField = null;
    this.fish = [];
    this.effect = null;
  }

  private addPedestal(x: number, z: number, radius = 0.78): void {
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.04, 0.12, 40),
      this.assets.basalt,
    );
    pedestal.position.set(x, 0.06, z);
    pedestal.receiveShadow = true;
    this.content.add(pedestal);
  }

  private buildMaterialWall(): void {
    this.platform.visible = true;
    const geometry = new THREE.SphereGeometry(0.58, 36, 24);
    MATERIAL_ASSETS.forEach((asset, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);
      const x = (column - 2) * 1.72;
      const z = (row - 1) * 1.72;
      this.addPedestal(x, z, 0.7);
      const sample = new THREE.Mesh(geometry, asset.material(this.assets));
      sample.position.set(x, 0.83, z);
      sample.castShadow = true;
      sample.receiveShadow = true;
      sample.userData.assetId = asset.id;
      this.content.add(sample);
      this.selectable.set(asset.id, sample);
    });
    this.contentOwnsMaterials = false;
  }

  private buildPropDisplay(): void {
    this.platform.visible = true;
    PROP_ASSETS.forEach((asset, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);
      const x = (column - 2) * 1.85;
      const z = (row - 0.5) * 2.05;
      this.addPedestal(x, z, 0.82);
      const prop = createDecorAsset(asset.id, this.assets, 500 + index * 37);
      prop.position.set(x, 0.12, z);
      prop.rotation.y = (index % 3 - 1) * 0.35;
      prop.scale.setScalar(asset.id === 'branch-arch' ? 0.9 : 1.05);
      prop.userData.assetId = asset.id;
      prop.traverse((child) => { child.userData.assetId = asset.id; });
      this.content.add(prop);
      this.selectable.set(asset.id, prop);
    });
    this.contentOwnsMaterials = false;
  }

  private buildFishDisplay(): void {
    this.platform.visible = true;
    const speciesId = this.selectedId as FishSpeciesId;
    const species = FISH_SPECIES[speciesId];
    const fish = new Fish(species, TANKS['standard-30'], this.rng, `showroom-${speciesId}`, this.assets);
    fish.setGrowthScale(species.adultScale * 2.75);
    fish.setDetailLevel(true);
    fish.position.set(0, 1.25, 0);
    fish.group.rotation.y = 0;
    this.content.add(fish.group);
    this.fish = [fish];
    this.contentOwnsMaterials = false;
  }

  private buildEffectDisplay(): void {
    this.platform.visible = true;
    const effect = createAquariumEffect(this.selectedId as EffectId, this.assets);
    effect.group.position.y = 0.05;
    this.content.add(effect.group);
    this.effect = effect;
    this.contentOwnsMaterials = true;
  }

  private buildAquariumDisplay(tankId: TankId = this.selectedId as TankId): void {
    this.platform.visible = false;
    const tank = TANKS[tankId] ?? TANKS['standard-30'];
    const world = new AquariumWorld(tank, this.assets);
    world.setWaterQuality(94);
    this.content.add(world.group);
    this.world = world;
    const decorField = new DecorField(this.assets);
    const decor: DecorPlacementState[] = [
      { id: 'rock-a', kind: 'rock', x: -tank.width * 0.27, z: -tank.depth * 0.18, rotation: 0.3 },
      { id: 'rock-b', kind: 'rock', x: tank.width * 0.3, z: tank.depth * 0.12, rotation: 1.2 },
      { id: 'wood', kind: 'driftwood', x: tank.width * 0.05, z: -tank.depth * 0.23, rotation: -0.5 },
      { id: 'plant-a', kind: 'plant', x: -tank.width * 0.38, z: -tank.depth * 0.28, rotation: 0 },
      { id: 'plant-b', kind: 'anubias', x: tank.width * 0.36, z: -tank.depth * 0.25, rotation: 0 },
    ];
    decorField.sync(decor, null);
    this.content.add(decorField.group);
    this.decorField = decorField;
    const speciesIds: FishSpeciesId[] = ['guppy', 'zebra-danio', 'neon-tetra'];
    this.fish = speciesIds.map((id, index) => {
      const fish = new Fish(FISH_SPECIES[id], tank, this.rng, `showroom-tank-${id}`, this.assets);
      fish.setGrowthScale(FISH_SPECIES[id].adultScale * 0.9);
      fish.position.set((index - 1) * tank.width * 0.17, tank.height * (0.48 + index * 0.08), 0);
      this.content.add(fish.group);
      return fish;
    });
    this.cleanupContent = () => {
      for (const fish of this.fish) fish.dispose();
      this.decorField?.dispose();
      this.world?.dispose();
    };
    this.contentOwnsMaterials = false;
  }

  private buildRenderDisplay(): void {
    this.buildAquariumDisplay('standard-30');
    this.applyQualityPreset(this.selectedId as QualityPresetId);
  }

  private applyQualityPreset(id: QualityPresetId): void {
    const preset = QUALITY_PRESETS.find((item) => item.id === id)!;
    resizeRenderer(this.renderer, this.camera, preset.maxDpr);
    this.pipeline.setSize();
    this.pipeline.applyPreset(preset);
    this.renderer.shadowMap.enabled = preset.shadows;
    this.keyLight.castShadow = preset.shadows;
    this.keyLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    this.keyLight.shadow.map?.dispose();
    this.keyLight.shadow.map = null;
    this.renderer.toneMappingExposure = preset.exposure;
    this.scene.environmentIntensity = preset.environmentIntensity;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = preset.fogNear;
      this.scene.fog.far = preset.fogFar;
    }
    this.assets.water.opacity = preset.waterOpacity;
    const particles = this.world?.group.getObjectByName('suspended-particles');
    if (particles) particles.visible = preset.suspendedParticles;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private frameCamera(): void {
    if (this.showroomId === 'mats') {
      this.defaultCameraPosition.set(0, 5.6, 9.8);
      this.defaultTarget.set(0, 0.65, 0);
    } else if (this.showroomId === 'props') {
      this.defaultCameraPosition.set(0, 4.6, 9.2);
      this.defaultTarget.set(0, 0.75, 0);
    } else if (this.showroomId === 'fish') {
      this.defaultCameraPosition.set(3.4, 2.15, 6.2);
      this.defaultTarget.set(0, 1.2, 0);
    } else if (this.showroomId === 'fx') {
      this.defaultCameraPosition.set(4.2, 3.1, 7.2);
      this.defaultTarget.set(0, 1.45, 0);
    } else {
      const tank = TANKS[this.selectedId as TankId] ?? TANKS['standard-30'];
      const distance = Math.max(tank.width * 1.35, tank.height * 2.25, tank.depth * 2.8);
      this.defaultCameraPosition.set(tank.width * 0.72, tank.height * 1.28, distance);
      this.defaultTarget.set(0, tank.height * 0.43, 0);
    }
    if (this.canvas.clientWidth < 700) this.defaultCameraPosition.multiplyScalar(1.22);
  }

  private resetView(): void {
    this.camera.position.copy(this.defaultCameraPosition);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  private updateSelectionHalo(): void {
    const object = this.selectable.get(this.selectedId);
    this.selectionHalo.visible = Boolean(object);
    if (!object) return;
    this.selectionHalo.position.x = object.position.x;
    this.selectionHalo.position.z = object.position.z;
    const scale = this.showroomId === 'mats' ? 0.92 : 1.08;
    this.selectionHalo.scale.setScalar(scale);
  }

  private update(deltaSeconds: number): void {
    this.frame += 1;
    if (this.paused || this.reducedMotion) return;
    this.elapsed += Math.min(deltaSeconds, 0.05);
    const time = this.reducedMotion ? 0 : this.elapsed;
    this.controls.update(deltaSeconds);
    this.world?.update(time);
    this.decorField?.update(time);
    this.effect?.update(time, deltaSeconds);
    if (this.showroomId === 'fish' && this.fish[0]) {
      if (this.fish[0].isResting) {
        this.fish[0].reset(this.rng);
        this.fish[0].setGrowthScale(FISH_SPECIES[this.selectedId as FishSpeciesId].adultScale * 2.75);
        this.fish[0].position.set(0, 1.25, 0);
        this.fish[0].group.rotation.y = 0;
      }
      this.fish[0].update(this.reducedMotion ? 0 : deltaSeconds, time, 0);
      this.fish[0].position.set(0, 1.25, 0);
    } else if (this.world) {
      for (const fish of this.fish) fish.update(this.reducedMotion ? 0 : deltaSeconds, time, 0.24);
    }
  }

  private render(): void {
    this.pipeline.render(0);
    this.publishDiagnostics();
  }

  private resize(): void {
    const maxDpr = this.showroomId === 'render'
      ? QUALITY_PRESETS.find((item) => item.id === this.selectedId)?.maxDpr ?? 1.5
      : this.canvas.clientWidth < 700 ? 1.5 : 1.75;
    resizeRenderer(this.renderer, this.camera, maxDpr);
    this.pipeline.setSize();
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width > 900) this.camera.setViewOffset(width, height, -Math.min(170, width * 0.12), 0, width, height);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private readonly onResize = (): void => {
    this.resize();
    this.frameCamera();
    this.resetView();
  };

  private readonly onVisibilityChange = (): void => {
    this.audio.setPaused(document.visibilityState === 'hidden');
  };

  private readonly onReducedMotionChange = (): void => {
    this.reducedMotion = this.reducedMotionQuery.matches;
    this.controls.autoRotate = !this.reducedMotion;
    this.world?.setReducedMotion(this.reducedMotion);
    this.decorField?.setReducedMotion(this.reducedMotion);
    this.updateAudioButton();
  };

  private publishDiagnostics(): void {
    if (!this.initialized) return;
    const diagnostics: ShowroomDiagnostics = {
      ready: this.ready,
      showroom: this.showroomId,
      selectedId: this.selectedId,
      frame: this.frame,
      elapsed: this.elapsed,
      paused: this.paused,
      reducedMotion: this.reducedMotion,
      renderer: {
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: this.renderer.getPixelRatio(),
      },
      audio: this.audio.getDiagnostics(),
    };
    window.__THREE_SHOWROOM_DIAGNOSTICS__ = diagnostics;
    window.__THREE_GAME_DIAGNOSTICS__ = diagnostics as unknown as Window['__THREE_GAME_DIAGNOSTICS__'];
  }

  private installTestHooks(): void {
    window.__THREE_SHOWROOM_TEST_HOOKS__ = {
      select: (id: string) => {
        this.select(id);
        return { state: id };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.paused = paused;
        this.updateAudioButton();
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
        this.controls.autoRotate = !enabled;
        this.world?.setReducedMotion(enabled);
        this.decorField?.setReducedMotion(enabled);
        this.updateAudioButton();
      },
    };
  }
}
