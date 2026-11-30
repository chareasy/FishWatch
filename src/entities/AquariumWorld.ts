import * as THREE from 'three';
import type { AquariumAssets } from '../assets/AquariumAssets';
import type { QualityPreset } from '../assets/QualityPresets';
import type { SubstrateKind, TankDefinition } from '../game/config';
import { SUBSTRATE_DEFINITIONS } from '../game/config';
import { createSeededRandom } from '../utils/random';
import { disposeObject3D } from '../utils/dispose';

const NIGHT_WATER = new THREE.Color('#8ac4cf');
const CLEAR_WATER = new THREE.Color('#b3f0ea');
const POOR_WATER = new THREE.Color('#9aa878');
const NIGHT_CAUSTIC = new THREE.Color('#6f9fb0');
const DAY_CAUSTIC = new THREE.Color('#d8f0c8');
/**
 * Height of the light fixture's centre. Kept in one place so the fixture, its
 * bracket and the spot light in Game all agree on where the lamp hangs.
 */
export function lampCenterHeight(tank: TankDefinition): number {
  return tank.height + Math.max(0.72, tank.height * 0.26);
}

/**
 * Soft warm pool that always sits behind the aquarium. The sprite is
 * repositioned relative to the camera every frame so the backdrop light reads
 * from any orbit angle, and it can never occlude the tank.
 */
function poolTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  const gradient = context.createRadialGradient(128, 128, 8, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255, 205, 158, 0.4)');
  gradient.addColorStop(0.5, 'rgba(255, 194, 142, 0.13)');
  gradient.addColorStop(1, 'rgba(255, 188, 134, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function backdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  const gradient = context.createLinearGradient(0, 0, 0, 512);
  gradient.addColorStop(0, '#a9bfaf');
  gradient.addColorStop(0.45, '#8ba696');
  gradient.addColorStop(1, '#6f8c7c');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 512);
  const random = createSeededRandom(512);
  for (let index = 0; index < 90; index += 1) {
    context.fillStyle = `rgba(54,78,66,${0.02 + random() * 0.035})`;
    context.beginPath();
    context.arc(random() * 256, random() * 512, 2 + random() * 22, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class AquariumWorld {
  readonly group = new THREE.Group();

  private readonly waterSurface: THREE.Mesh;
  private readonly water: THREE.Mesh<THREE.BoxGeometry, THREE.MeshPhysicalMaterial>;
  private readonly caustics: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly bubbles: THREE.InstancedMesh;
  private readonly suspendedParticles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly bubbleSeeds: Array<{ x: number; y: number; z: number; speed: number; scale: number }> = [];
  private readonly transform = new THREE.Object3D();
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly backdropMap = backdropTexture();
  private readonly poolMap = poolTexture();
  private pool: THREE.Sprite | null = null;
  private readonly poolTarget = new THREE.Vector3(0, 1.9, 0);
  private readonly poolDirection = new THREE.Vector3();
  private reducedMotion = false;
  private daylight = 1;
  private waterQuality = 100;
  private substrate: SubstrateKind = 'sand';
  private substrateMesh: THREE.Mesh | null = null;
  private gravelMesh: THREE.InstancedMesh | null = null;
  private lampOn = true;
  private lampBrightness = 0.8;
  private lampGroup: THREE.Group | null = null;
  private lightShaft: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial> | null = null;
  private causticsDetail: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly ripples: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly rippleLife: number[] = [];
  private quality: QualityPreset | null = null;
  private causticOpacity = 0.14;
  private lastUpdateTime = 0;

  constructor(
    private readonly tank: TankDefinition,
    private readonly assets: AquariumAssets,
  ) {
    this.group.add(this.createPool());
    this.group.add(this.createRoomFloor());
    this.group.add(this.createFloorGlow());
    this.group.add(this.createCabinet());
    this.group.add(this.createBackdrop());
    this.group.add(this.createTankFrame());
    this.group.add(this.createLamp());
    this.group.add(this.createSubstrate());
    this.group.add(this.createGravel());
    this.water = this.createWater();
    this.group.add(this.water);
    this.waterSurface = this.createWaterSurface();
    this.group.add(this.waterSurface);
    this.caustics = this.createCaustics();
    this.group.add(this.caustics);
    this.causticsDetail = this.createCausticDetail();
    this.group.add(this.causticsDetail);
    this.lightShaft = this.createLightShaft();
    this.group.add(this.lightShaft);
    this.createRipples();
    this.bubbles = this.createBubbles();
    this.group.add(this.bubbles);
    this.suspendedParticles = this.createSuspendedParticles();
    this.group.add(this.suspendedParticles);
    this.update(0);
  }

  update(elapsedSeconds: number): void {
    const time = this.reducedMotion ? 0 : elapsedSeconds;
    this.waterSurface.position.y = this.tank.height - 0.12 + Math.sin(time * 0.8) * 0.006;
    this.assets.waterNormal.offset.set(time * 0.014, time * -0.01);
    this.assets.causticMap.offset.set(time * 0.018, time * 0.011);
    const causticPulse = 0.9 + (Math.sin(time * 0.45) + 1) * 0.08;
    this.caustics.material.opacity = this.causticOpacity * causticPulse;
    this.caustics.material.color.copy(NIGHT_CAUSTIC).lerp(DAY_CAUSTIC, this.daylight);
    if (this.causticsDetail) {
      this.causticsDetail.material.opacity = this.causticOpacity * 0.48 * causticPulse;
      this.causticsDetail.material.color.copy(NIGHT_CAUSTIC).lerp(DAY_CAUSTIC, this.daylight);
    }
    this.suspendedParticles.material.opacity = (0.012 + this.daylight * 0.05) * (this.quality?.suspendedParticles ? 1 : 0);
    if (this.lightShaft) {
      this.lightShaft.material.uniforms.uStrength.value = this.lampOn ? this.lampBrightness : 0;
    }
    const frameDelta = Math.max(0, time - this.lastUpdateTime);
    this.lastUpdateTime = time;
    this.updateRipples(frameDelta);

    for (let index = 0; index < this.bubbleSeeds.length; index += 1) {
      const seed = this.bubbleSeeds[index];
      const rise = (seed.y + time * seed.speed) % (this.tank.height - 0.35);
      this.transform.position.set(
        seed.x + Math.sin(time * 0.7 + index) * 0.045,
        0.2 + rise,
        seed.z,
      );
      this.transform.scale.setScalar(seed.scale * (0.75 + rise / this.tank.height * 0.35));
      this.transform.updateMatrix();
      this.bubbles.setMatrixAt(index, this.transform.matrix);
    }
    this.bubbles.instanceMatrix.needsUpdate = true;
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) this.update(0);
  }

  setDaylight(value: number): void {
    this.daylight = THREE.MathUtils.clamp(value, 0, 1);
    this.updateLampVisual();
    this.updateWaterAppearance();
  }

  /** Keeps the warm backdrop pool behind the tank for the current camera. */
  updateBackdrop(cameraPosition: THREE.Vector3): void {
    if (!this.pool) return;
    this.poolDirection.copy(cameraPosition).sub(this.poolTarget);
    this.poolDirection.y = 0;
    if (this.poolDirection.lengthSq() < 0.0001) return;
    this.poolDirection.normalize();
    this.pool.position.copy(this.poolTarget).addScaledVector(this.poolDirection, -8.5);
    this.pool.position.y = 1.9;
  }

  setWaterQuality(quality: number): void {
    this.waterQuality = THREE.MathUtils.clamp(quality, 0, 100);
    this.updateWaterAppearance();
  }

  setSubstrate(kind: SubstrateKind): void {
    if (this.substrate === kind) return;
    this.substrate = kind;
    const substrateDef = SUBSTRATE_DEFINITIONS[kind];
    if (this.substrateMesh) {
      const material = this.substrateMesh.material as THREE.MeshStandardMaterial;
      material.color.set(substrateDef.color);
    }
    if (this.gravelMesh) {
      const gravelColors = [substrateDef.gravelColor, '#a19374', '#5e6256', '#b2a282', '#706d5d'];
      const color = new THREE.Color();
      for (let index = 0; index < this.gravelMesh.count; index += 1) {
        color.set(gravelColors[index % gravelColors.length]);
        this.gravelMesh.setColorAt(index, color);
      }
      this.gravelMesh.instanceColor!.needsUpdate = true;
    }
  }

  setLampOn(on: boolean): void {
    this.lampOn = on;
    this.updateCaustics();
    this.updateLampVisual();
  }

  setLampBrightness(brightness: number): void {
    this.lampBrightness = THREE.MathUtils.clamp(brightness, 0, 1);
    this.updateCaustics();
    this.updateLampVisual();
  }

  setQuality(preset: QualityPreset): void {
    this.quality = preset;
    this.water.material.opacity = preset.waterOpacity;
    this.suspendedParticles.visible = preset.suspendedParticles;
    if (this.causticsDetail) this.causticsDetail.visible = preset.postProcessing && preset.shadows;
    if (this.lightShaft) this.lightShaft.visible = preset.shadows;
    this.updateCaustics();
  }

  triggerFeeding(points: ReadonlyArray<{ x: number; z: number }>): void {
    for (let index = 0; index < Math.min(points.length, this.ripples.length); index += 1) {
      const ripple = this.ripples[index];
      ripple.position.set(points[index].x, this.tank.height - 0.105, points[index].z);
      ripple.visible = true;
      this.rippleLife[index] = 1;
    }
  }

  private updateLampVisual(): void {
    if (this.pool) {
      const lamp = this.lampOn ? 0.08 + this.lampBrightness * 0.1 : 0.04;
      this.pool.material.opacity = lamp * (0.5 + this.daylight * 0.5);
    }
    if (!this.lampGroup) return;
    this.lampGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.emissive) {
        mesh.material.emissiveIntensity = this.lampOn ? 0.2 + this.lampBrightness * 0.45 : 0;
      }
    });
  }

  private updateCaustics(): void {
    const lampBoost = this.lampOn ? this.lampBrightness * 0.3 : 0;
    const detailBoost = this.quality?.postProcessing ? 1.15 : 1;
    this.causticOpacity = (0.05 + this.daylight * 0.15 + lampBoost * 1.2) * detailBoost;
    if (this.lightShaft) {
      this.lightShaft.material.uniforms.uStrength.value = this.lampOn ? this.lampBrightness : 0;
    }
  }

  private updateWaterAppearance(): void {
    const clarity = this.waterQuality / 100;
    const qualityColor = POOR_WATER.clone().lerp(CLEAR_WATER, clarity);
    this.water.material.color.copy(NIGHT_WATER).lerp(qualityColor, 0.22 + this.daylight * 0.78);
    this.water.material.opacity = 0.095 - clarity * 0.07 + (1 - this.daylight) * 0.014;
  }

  dispose(): void {
    disposeObject3D(this.group, false);
    this.backdropMap.dispose();
    this.poolMap.dispose();
    for (const material of this.ownedMaterials) material.dispose();
  }

  private own<T extends THREE.Material>(material: T): T {
    this.ownedMaterials.push(material);
    return material;
  }

  private createPool(): THREE.Sprite {
    const material = this.own(new THREE.SpriteMaterial({
      map: this.poolMap,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }));
    const pool = new THREE.Sprite(material);
    pool.scale.set(10, 5.8, 1);
    pool.position.set(0, 1.9, -7.5);
    pool.renderOrder = -2;
    pool.visible = false;
    this.pool = pool;
    return pool;
  }

  private createRoomFloor(): THREE.Mesh {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      this.own(new THREE.MeshStandardMaterial({ color: '#a29d8d', roughness: 0.82 })),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.08;
    floor.receiveShadow = true;
    return floor;
  }

  private createFloorGlow(): THREE.Mesh {
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width * 2.8, this.tank.depth * 3.2),
      this.own(new THREE.MeshBasicMaterial({
        map: this.assets.floorGlowMap,
        transparent: true,
        opacity: 0.03,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -1.07;
    glow.renderOrder = 0;
    return glow;
  }

  private createCabinet(): THREE.Group {
    const cabinet = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width + 0.45, 0.86, this.tank.depth + 0.38),
      this.assets.cabinet,
    );
    body.position.y = -0.55;
    body.castShadow = true;
    body.receiveShadow = true;
    cabinet.add(body);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width + 0.2, 0.12, this.tank.depth + 0.16),
      this.assets.frame,
    );
    plinth.position.y = -0.97;
    cabinet.add(plinth);

    const doorMaterial = this.own(new THREE.MeshStandardMaterial({
      color: '#3a2e24', roughness: 0.55,
    }));
    const door = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width * 0.72, 0.62),
      doorMaterial,
    );
    door.position.set(0, -0.53, this.tank.depth / 2 + 0.195);
    cabinet.add(door);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.2, 0.025),
      this.assets.frame,
    );
    handle.position.set(this.tank.width * 0.32, -0.53, this.tank.depth / 2 + 0.215);
    cabinet.add(handle);
    return cabinet;
  }

  private createBackdrop(): THREE.Mesh {
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width - 0.08, this.tank.height),
      this.own(new THREE.MeshStandardMaterial({
        map: this.backdropMap,
        color: '#ffffff',
        roughness: 1,
      })),
    );
    backdrop.position.set(0, this.tank.height / 2, -this.tank.depth / 2 + 0.015);
    backdrop.receiveShadow = true;
    return backdrop;
  }

  private createTankFrame(): THREE.Group {
    const frame = new THREE.Group();
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width, this.tank.height),
      this.assets.glass,
    );
    back.position.set(0, this.tank.height / 2, -this.tank.depth / 2 - 0.005);
    frame.add(back);

    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width, this.tank.height),
      this.assets.glass,
    );
    front.position.set(0, this.tank.height / 2, this.tank.depth / 2);
    frame.add(front);

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(this.tank.depth, this.tank.height),
        this.assets.glass,
      );
      panel.rotation.y = Math.PI / 2;
      panel.position.set(side * this.tank.width / 2, this.tank.height / 2, 0);
      frame.add(panel);
    }

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width + 0.18, 0.14, this.tank.depth + 0.18),
      this.assets.frame,
    );
    base.position.y = -0.04;
    base.castShadow = true;
    base.receiveShadow = true;
    frame.add(base);

    const longRimGeometry = new THREE.BoxGeometry(this.tank.width + 0.16, 0.075, 0.085);
    const shortRimGeometry = new THREE.BoxGeometry(0.085, 0.075, this.tank.depth + 0.16);
    for (const z of [-this.tank.depth / 2, this.tank.depth / 2]) {
      const rim = new THREE.Mesh(longRimGeometry, this.assets.frame);
      rim.position.set(0, this.tank.height + 0.015, z);
      rim.castShadow = true;
      frame.add(rim);
      const seal = new THREE.Mesh(
        new THREE.BoxGeometry(this.tank.width, 0.028, 0.035),
        this.assets.silicone,
      );
      seal.position.set(0, this.tank.height - 0.035, z + Math.sign(z) * -0.025);
      frame.add(seal);
    }
    for (const x of [-this.tank.width / 2, this.tank.width / 2]) {
      const rim = new THREE.Mesh(shortRimGeometry, this.assets.frame);
      rim.position.set(x, this.tank.height + 0.015, 0);
      rim.castShadow = true;
      frame.add(rim);
    }

    const reflectionMaterial = this.own(new THREE.MeshBasicMaterial({
      color: '#d7ede3', transparent: true, opacity: 0.055, depthWrite: false,
    }));
    for (const x of [-this.tank.width * 0.31, this.tank.width * 0.18]) {
      const reflection = new THREE.Mesh(
        new THREE.PlaneGeometry(0.045, this.tank.height * 0.88),
        reflectionMaterial,
      );
      reflection.position.set(x, this.tank.height * 0.51, this.tank.depth / 2 + 0.008);
      reflection.rotation.z = -0.13;
      reflection.renderOrder = 9;
      frame.add(reflection);
    }
    return frame;
  }

  private createLamp(): THREE.Group {
    const lamp = new THREE.Group();
    const lampMaterial = this.own(new THREE.MeshStandardMaterial({
      color: '#2a2a2a', roughness: 0.6, metalness: 0.4,
    }));
    const bulbMaterial = this.own(new THREE.MeshStandardMaterial({
      color: '#fff8e7', emissive: '#fff4d6', emissiveIntensity: 0.8,
      roughness: 0.3, metalness: 0.1,
    }));
    const armMaterial = this.own(new THREE.MeshStandardMaterial({
      color: '#2f3734', roughness: 0.32, metalness: 0.85,
    }));
    const clampMaterial = this.own(new THREE.MeshStandardMaterial({
      color: '#141917', roughness: 0.5, metalness: 0.55,
    }));

    const lampWidth = this.tank.width * 0.85;
    const lampDepth = this.tank.depth * 0.42;
    const lampHeight = 0.18;
    const lampY = lampCenterHeight(this.tank);
    const bodyBottom = lampY - lampHeight / 2;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(lampWidth, lampHeight, lampDepth),
      lampMaterial,
    );
    body.position.y = lampY;
    body.castShadow = true;
    body.receiveShadow = true;
    lamp.add(body);

    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(lampWidth * 0.92, 0.04, lampDepth * 0.85),
      bulbMaterial,
    );
    bulb.position.y = bodyBottom - 0.02;
    lamp.add(bulb);

    // Clamp on the back rim; the arm below hangs the fixture off the aquarium
    // instead of leaving it floating on the water surface.
    const rimZ = this.tank.depth / 2;
    const clampZ = -rimZ - 0.02;
    const rodZ = -rimZ - 0.07;
    const clamp = new THREE.Mesh(
      new THREE.BoxGeometry(lampWidth * 0.3, 0.2, 0.26),
      clampMaterial,
    );
    clamp.position.set(0, this.tank.height + 0.08, clampZ);
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.09, 16),
      armMaterial,
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, this.tank.height + 0.08, clampZ - 0.15);
    lamp.add(knob);
    clamp.castShadow = true;
    clamp.receiveShadow = true;
    lamp.add(clamp);

    // Single central arm: clamped to the back rim, it rises behind the tank and
    // meets the rear face of the fixture, so the lamp visibly hangs off the rim.
    const lampRearZ = -lampDepth / 2 - 0.02;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, this.tank.height + 0.02, rodZ),
      new THREE.Vector3(0, this.tank.height + 0.62, rodZ),
      new THREE.Vector3(0, lampY - 0.12, rodZ + 0.03),
      new THREE.Vector3(0, lampY - 0.01, lampRearZ - 0.2),
      new THREE.Vector3(0, lampY, lampRearZ - 0.01),
    ], false, 'catmullrom', 0.28);
    const arm = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 40, 0.075, 14, false),
      armMaterial,
    );
    arm.castShadow = true;
    arm.receiveShadow = true;
    lamp.add(arm);

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.2, 0.07),
      clampMaterial,
    );
    plate.position.set(0, lampY, lampRearZ + 0.03);
    plate.castShadow = true;
    lamp.add(plate);

    this.lampGroup = lamp;
    return lamp;
  }

  private createSubstrate(): THREE.Group {
    const substrate = new THREE.Group();
    const substrateDef = SUBSTRATE_DEFINITIONS[this.substrate];
    const substrateMaterial = this.own(new THREE.MeshStandardMaterial({
      map: this.assets.sandMap,
      normalMap: this.assets.sandNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: substrateDef.color,
      roughness: 0.93,
      metalness: 0.02,
      envMapIntensity: 0.45,
    }));
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width - 0.12, 0.13, this.tank.depth - 0.12),
      substrateMaterial,
    );
    base.position.y = 0.055;
    base.receiveShadow = true;
    substrate.add(base);
    this.substrateMesh = base;

    const geometry = new THREE.PlaneGeometry(
      this.tank.width - 0.14,
      this.tank.depth - 0.14,
      40,
      24,
    );
    const positions = geometry.attributes.position;
    const random = createSeededRandom(811);
    for (let index = 0; index < positions.count; index += 1) {
      positions.setZ(index, random() * 0.035);
    }
    geometry.computeVertexNormals();
    const sand = new THREE.Mesh(geometry, substrateMaterial);
    sand.rotation.x = -Math.PI / 2;
    sand.position.y = 0.135;
    sand.receiveShadow = true;
    substrate.add(sand);
    return substrate;
  }

  private createGravel(): THREE.InstancedMesh {
    const random = createSeededRandom(822);
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const substrateDef = SUBSTRATE_DEFINITIONS[this.substrate];
    const gravelColors = [substrateDef.gravelColor, '#a19374', '#5e6256', '#b2a282', '#706d5d'];
    const gravel = new THREE.InstancedMesh(geometry, this.assets.rock, 180);
    for (let index = 0; index < gravel.count; index += 1) {
      const scale = 0.025 + random() * 0.055;
      this.transform.position.set(
        (random() - 0.5) * (this.tank.width - 0.3),
        0.14 + scale * 0.28,
        (random() - 0.5) * (this.tank.depth - 0.3),
      );
      this.transform.rotation.set(random() * 3, random() * 3, random() * 3);
      this.transform.scale.set(scale * (1 + random()), scale * 0.65, scale);
      this.transform.updateMatrix();
      gravel.setMatrixAt(index, this.transform.matrix);
      gravel.setColorAt(index, new THREE.Color(gravelColors[Math.floor(random() * gravelColors.length)]));
    }
    gravel.receiveShadow = true;
    this.gravelMesh = gravel;
    return gravel;
  }

  private createWater(): THREE.Mesh<THREE.BoxGeometry, THREE.MeshPhysicalMaterial> {
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width - 0.1, this.tank.height - 0.2, this.tank.depth - 0.1),
      this.assets.water,
    );
    water.position.y = this.tank.height / 2 - 0.02;
    water.renderOrder = 3;
    return water;
  }

  private createWaterSurface(): THREE.Mesh {
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width - 0.1, this.tank.depth - 0.1, 24, 16),
      this.assets.waterSurface,
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = this.tank.height - 0.12;
    surface.renderOrder = 4;
    return surface;
  }

  private createCaustics(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const caustics = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width - 0.18, this.tank.depth - 0.18),
      this.own(new THREE.MeshBasicMaterial({
        map: this.assets.causticMap,
        color: '#d8f0c8',
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    caustics.rotation.x = -Math.PI / 2;
    caustics.position.y = 0.178;
    caustics.renderOrder = 2;
    return caustics;
  }

  private createCausticDetail(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
    const detail = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width - 0.5, this.tank.depth - 0.5),
      this.own(new THREE.MeshBasicMaterial({
        map: this.assets.causticMap,
        color: '#dff3d2',
        transparent: true,
        opacity: 0.03,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    detail.rotation.x = -Math.PI / 2;
    detail.rotation.z = 0.42;
    detail.scale.set(1.15, 1.15, 1);
    detail.position.y = 0.182;
    detail.renderOrder = 2;
    detail.visible = false;
    return detail;
  }

  private createLightShaft(): THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial> {
    const height = lampCenterHeight(this.tank) - 0.14;
    const material = this.own(new THREE.ShaderMaterial({
      uniforms: {
        uStrength: { value: 0 },
        uHeight: { value: height },
        uColor: { value: new THREE.Color('#e8f6dc') },
      },
      vertexShader: /* glsl */ `
        uniform float uHeight;
        varying float vY;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vY = position.y / uHeight + 0.5;
          vNormalView = normalize(normalMatrix * normal);
          vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-viewPosition.xyz);
          gl_Position = projectionMatrix * viewPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uStrength;
        uniform vec3 uColor;
        varying float vY;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float beam = smoothstep(0.0, 0.16, vY) * (1.0 - smoothstep(0.7, 1.0, vY) * 0.3);
          float facing = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          beam *= smoothstep(0.0, 0.55, facing);
          gl_FragColor = vec4(uColor * beam * uStrength * 0.012, 1.0);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    const shaft = new THREE.Mesh(
      new THREE.ConeGeometry(this.tank.width * 0.34, height, 32, 1, true),
      material,
    );
    shaft.position.set(0, height / 2, -0.04);
    shaft.renderOrder = 6;
    shaft.visible = false;
    return shaft;
  }

  private createRipples(): void {
    const geometry = new THREE.RingGeometry(0.05, 0.075, 32);
    for (let index = 0; index < 6; index += 1) {
      const ripple = new THREE.Mesh(geometry, this.own(new THREE.MeshBasicMaterial({
        color: '#c7e9dc', transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      })));
      ripple.rotation.x = -Math.PI / 2;
      ripple.position.y = this.tank.height - 0.105;
      ripple.renderOrder = 7;
      ripple.visible = false;
      this.ripples.push(ripple);
      this.rippleLife.push(0);
      this.group.add(ripple);
    }
  }

  private updateRipples(deltaSeconds: number): void {
    for (let index = 0; index < this.ripples.length; index += 1) {
      const life = this.rippleLife[index];
      if (life <= 0) continue;
      const nextLife = Math.max(0, life - deltaSeconds * 0.85);
      this.rippleLife[index] = nextLife;
      const ripple = this.ripples[index];
      if (nextLife <= 0) {
        ripple.visible = false;
        ripple.material.opacity = 0;
        continue;
      }
      const progress = 1 - nextLife;
      ripple.scale.setScalar(1 + progress * 4.5);
      ripple.material.opacity = (1 - progress) * 0.26;
    }
  }

  private createBubbles(): THREE.InstancedMesh {
    const random = createSeededRandom(833);
    const material = this.own(new THREE.MeshPhysicalMaterial({
      color: '#d3eee3', roughness: 0.06, metalness: 0.12,
      transparent: true, opacity: 0.3, depthWrite: false,
      clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2,
    }));
    const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), material, 30);
    bubbles.frustumCulled = false;
    bubbles.renderOrder = 5;
    for (let index = 0; index < bubbles.count; index += 1) {
      this.bubbleSeeds.push({
        x: (random() - 0.5) * (this.tank.width - 0.6),
        y: random() * (this.tank.height - 0.35),
        z: (random() - 0.5) * (this.tank.depth - 0.6),
        speed: 0.09 + random() * 0.16,
        scale: 0.009 + random() * 0.017,
      });
    }
    return bubbles;
  }

  private createSuspendedParticles(): THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
    const random = createSeededRandom(844);
    const positions = new Float32Array(120 * 3);
    for (let index = 0; index < 120; index += 1) {
      positions[index * 3] = (random() - 0.5) * (this.tank.width - 0.3);
      positions[index * 3 + 1] = 0.3 + random() * (this.tank.height - 0.5);
      positions[index * 3 + 2] = (random() - 0.5) * (this.tank.depth - 0.3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(geometry, this.own(new THREE.PointsMaterial({
      color: '#e8f4ea', size: 0.009, transparent: true, opacity: 0.2, depthWrite: false,
    })));
    particles.name = 'suspended-particles';
    return particles;
  }
}
