import * as THREE from 'three';
import type { AquariumAssets } from '../assets/AquariumAssets';
import { DECOR_DEFINITIONS } from '../game/config';
import type { FishSpeciesDefinition, TankDefinition } from '../game/config';
import type { DecorPlacementState, FoodPelletState } from '../game/types';
import { calculateSchoolingSteering } from '../systems/Schooling';
import type { SchoolingAgent } from '../systems/Schooling';
import { disposeObject3D } from '../utils/dispose';

type BodyStation = readonly [x: number, height: number, depthRatio: number, centerY: number];

const BODY_PROFILES: Record<FishSpeciesDefinition['shape'], BodyStation[]> = {
  guppy: [
    [-0.54, 0.018, 0.5, 0], [-0.46, 0.075, 0.55, 0.006], [-0.36, 0.15, 0.6, 0.012],
    [-0.22, 0.215, 0.62, 0.018], [-0.06, 0.24, 0.62, 0.02], [0.1, 0.215, 0.6, 0.014],
    [0.24, 0.165, 0.56, 0.004], [0.38, 0.105, 0.5, -0.006], [0.5, 0.042, 0.44, -0.01],
    [0.55, 0.012, 0.4, -0.012],
  ],
  danio: [
    [-0.56, 0.02, 0.5, 0], [-0.46, 0.06, 0.55, 0], [-0.34, 0.105, 0.58, 0.004],
    [-0.18, 0.14, 0.6, 0.008], [0, 0.155, 0.6, 0.01], [0.18, 0.142, 0.58, 0.008],
    [0.34, 0.108, 0.54, 0], [0.48, 0.06, 0.46, -0.004], [0.56, 0.024, 0.42, -0.006],
  ],
  tetra: [
    [-0.48, 0.02, 0.5, 0], [-0.4, 0.065, 0.56, 0.005], [-0.28, 0.13, 0.6, 0.01],
    [-0.12, 0.178, 0.62, 0.016], [0.04, 0.19, 0.62, 0.016], [0.2, 0.165, 0.58, 0.008],
    [0.34, 0.11, 0.54, 0], [0.45, 0.06, 0.46, -0.006], [0.49, 0.022, 0.42, -0.008],
  ],
  rasbora: [
    [-0.5, 0.02, 0.5, 0], [-0.42, 0.06, 0.56, 0], [-0.3, 0.11, 0.58, 0.006],
    [-0.14, 0.15, 0.6, 0.01], [0.04, 0.165, 0.6, 0.012], [0.2, 0.145, 0.56, 0.006],
    [0.34, 0.1, 0.52, 0], [0.46, 0.055, 0.46, -0.004], [0.5, 0.022, 0.42, -0.006],
  ],
  corydoras: [
    [-0.62, 0.016, 0.5, 0], [-0.54, 0.06, 0.56, 0.004], [-0.42, 0.12, 0.6, 0.01],
    [-0.26, 0.17, 0.64, 0.016], [-0.08, 0.2, 0.66, 0.022], [0.12, 0.205, 0.64, 0.024],
    [0.3, 0.175, 0.6, 0.018], [0.46, 0.11, 0.52, 0.006], [0.58, 0.04, 0.44, -0.004],
    [0.61, 0.012, 0.4, -0.006],
  ],
};

function smoothStations(stations: BodyStation[], samples = 26): BodyStation[] {
  const profile = new THREE.CatmullRomCurve3(
    stations.map(([x, height, , centerY]) => new THREE.Vector3(x, height, centerY)),
  );
  const depth = new THREE.CatmullRomCurve3(
    stations.map(([x, , depthRatio]) => new THREE.Vector3(x, depthRatio, 0)),
  );
  const result: BodyStation[] = [];
  for (let index = 0; index <= samples; index += 1) {
    const t = index / samples;
    const point = profile.getPoint(t);
    result.push([
      point.x,
      Math.max(0.008, point.y),
      Math.max(0.32, depth.getPoint(t).y),
      point.z,
    ]);
  }
  return result;
}

function bodyGeometry(shape: FishSpeciesDefinition['shape']): THREE.BufferGeometry {
  const stations = smoothStations(BODY_PROFILES[shape]);
  const radialSegments = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const minX = stations[0][0];
  const maxX = stations[stations.length - 1][0];

  for (let ring = 0; ring < stations.length; ring += 1) {
    const [x, height, depthRatio, centerY] = stations[ring];
    const u = (x - minX) / (maxX - minX);
    for (let segment = 0; segment <= radialSegments; segment += 1) {
      const v = segment / radialSegments;
      const angle = v * Math.PI * 2;
      const round = 1 - 0.12 * Math.abs(Math.cos(angle));
      positions.push(
        x,
        centerY + Math.sin(angle) * height * round,
        Math.cos(angle) * height * depthRatio * round,
      );
      uvs.push(u, THREE.MathUtils.clamp(0.5 + Math.sin(angle) * 0.5, 0, 1));
      // Countershading: darker along the back, paler towards the belly.
      const shade = 0.95 - Math.sin(angle) * 0.1 + (1 - u) * 0.02;
      colors.push(shade, shade, shade);
    }
  }

  const stride = radialSegments + 1;
  for (let ring = 0; ring < stations.length - 1; ring += 1) {
    for (let segment = 0; segment < radialSegments; segment += 1) {
      const a = ring * stride + segment;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const tailCenter = positions.length / 3;
  positions.push(stations[0][0], stations[0][3], 0);
  uvs.push(0, 0.5);
  colors.push(0.97, 0.97, 0.97);
  const headCenter = positions.length / 3;
  const lastStation = stations[stations.length - 1];
  positions.push(lastStation[0], lastStation[3], 0);
  uvs.push(1, 0.5);
  colors.push(0.94, 0.94, 0.94);
  const headRing = (stations.length - 1) * stride;
  for (let segment = 0; segment < radialSegments; segment += 1) {
    indices.push(tailCenter, segment, segment + 1);
    indices.push(headCenter, headRing + segment + 1, headRing + segment);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function bodyMetricsAt(shape: FishSpeciesDefinition['shape'], x: number): { height: number; depth: number } {
  const stations = BODY_PROFILES[shape];
  for (let index = 0; index < stations.length - 1; index += 1) {
    const current = stations[index];
    const next = stations[index + 1];
    if (x >= current[0] && x <= next[0]) {
      const t = (x - current[0]) / (next[0] - current[0]);
      const height = THREE.MathUtils.lerp(current[1], next[1], t);
      const depthRatio = THREE.MathUtils.lerp(current[2], next[2], t);
      return { height, depth: height * depthRatio };
    }
  }
  return { height: 0.02, depth: 0.01 };
}

function surfaceDepthAt(shape: FishSpeciesDefinition['shape'], x: number, y: number): number {
  const metrics = bodyMetricsAt(shape, x);
  const ratio = THREE.MathUtils.clamp(y / Math.max(metrics.height, 0.001), -1, 1);
  return metrics.depth * Math.sqrt(Math.max(0, 1 - ratio * ratio));
}

function finFanGeometry(
  outline: readonly (readonly [number, number])[],
  base: readonly [number, number],
  bulge = 0.018,
  segments = 16,
  yOffset?: (x: number) => number,
): THREE.BufferGeometry {
  const offset = yOffset ?? (() => 0);
  const positions = [base[0], base[1] + offset(base[0]), 0];
  const uvs = [0, 0.5];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const scaled = t * (outline.length - 1);
    const start = Math.min(Math.floor(scaled), outline.length - 2);
    const mix = scaled - start;
    const x = THREE.MathUtils.lerp(outline[start][0], outline[start + 1][0], mix);
    const y = THREE.MathUtils.lerp(outline[start][1], outline[start + 1][1], mix);
    positions.push(x, y + offset(x), Math.sin(Math.PI * t) * bulge);
    uvs.push(1, t);
  }
  for (let index = 1; index <= segments; index += 1) {
    indices.push(0, index, index + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function tailGeometry(speciesId: FishSpeciesDefinition['id']): THREE.BufferGeometry {
  if (speciesId === 'guppy') {
    return finFanGeometry([
      [0.02, 0.03], [-0.14, 0.14], [-0.3, 0.27], [-0.42, 0.31], [-0.36, 0.16],
      [-0.33, 0.02], [-0.36, -0.16], [-0.42, -0.31], [-0.3, -0.27], [-0.14, -0.14], [0.02, -0.03],
    ], [0.05, 0], 0.012);
  }
  if (speciesId === 'peppered-corydoras') {
    return finFanGeometry([
      [0.02, 0.03], [-0.12, 0.1], [-0.26, 0.16], [-0.32, 0.1], [-0.24, 0],
      [-0.32, -0.1], [-0.26, -0.16], [-0.12, -0.1], [0.02, -0.03],
    ], [0.04, 0], 0.01);
  }
  return finFanGeometry([
    [0.02, 0.03], [-0.12, 0.11], [-0.28, 0.2], [-0.4, 0.24], [-0.31, 0.08],
    [-0.29, 0], [-0.31, -0.08], [-0.4, -0.24], [-0.28, -0.2], [-0.12, -0.11], [0.02, -0.03],
  ], [0.05, 0], 0.012);
}

function dorsalGeometry(species: FishSpeciesDefinition): THREE.BufferGeometry {
  const offset = (x: number) => bodyMetricsAt(species.shape, x - 0.02).height * 0.9;
  if (species.id === 'guppy') {
    return finFanGeometry([
      [0.22, 0], [0.08, 0.14], [-0.08, 0.26], [-0.24, 0.24], [-0.34, 0.14], [-0.4, 0],
    ], [-0.02, 0.01], 0.008, 12, offset);
  }
  if (species.id === 'peppered-corydoras') {
    return finFanGeometry([
      [0.2, 0], [0.06, 0.11], [-0.1, 0.16], [-0.24, 0.13], [-0.32, 0],
    ], [-0.02, 0.01], 0.006, 10, offset);
  }
  return finFanGeometry([
    [0.2, 0], [0.06, 0.12], [-0.08, 0.17], [-0.22, 0.14], [-0.3, 0],
  ], [-0.02, 0.01], 0.006, 10, offset);
}

function analGeometry(species: FishSpeciesDefinition): THREE.BufferGeometry {
  const offset = (x: number) => -bodyMetricsAt(species.shape, x - 0.04).height * 0.88;
  return finFanGeometry([
    [0.04, 0], [-0.1, -0.07], [-0.22, -0.12], [-0.3, -0.09], [-0.34, 0],
  ], [-0.04, -0.01], 0.005, 9, offset);
}

function pectoralGeometry(): THREE.BufferGeometry {
  return finFanGeometry([
    [0.02, 0.01], [-0.06, -0.04], [-0.16, -0.11], [-0.24, -0.14], [-0.19, -0.16], [-0.08, -0.1], [0.01, -0.02],
  ], [0, 0], 0.004, 10);
}

export class Fish {
  readonly group = new THREE.Group();
  readonly velocity = new THREE.Vector3();

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get isResting(): boolean {
    return this.resting;
  }

  get isFeeding(): boolean {
    return this.feedingExcitement > 0.12;
  }

  get feedingIntensity(): number {
    return this.feedingExcitement;
  }

  private readonly target = new THREE.Vector3();
  private readonly restAnchor = new THREE.Vector3();
  private readonly desiredVelocity = new THREE.Vector3();
  private readonly wanderDirection = new THREE.Vector3();
  private readonly steering = new THREE.Vector3();
  private readonly tailPivot = new THREE.Group();
  private bodyMesh: THREE.Mesh | null = null;
  private bodyBasePositions: Float32Array | null = null;
  private readonly pectoralPivots: THREE.Group[] = [];
  private readonly fineDetails = new THREE.Group();
  private random: () => number;
  private phase: number;
  private retargetIn = 0;
  private turnAngle = 0;
  private resting = false;
  private restRemaining = 0;
  private restCooldown = 0;
  private feedingExcitement = 0;

  constructor(
    private readonly species: FishSpeciesDefinition,
    private readonly tank: TankDefinition,
    rng: () => number,
    readonly fishId: string,
    private readonly assets: AquariumAssets,
  ) {
    this.random = rng;
    this.phase = rng() * Math.PI * 2;
    this.group.position.set(
      (rng() - 0.5) * tank.width * 0.55,
      species.behavior === 'bottom'
        ? 0.4 + rng() * 0.3
        : 0.65 + rng() * (tank.height - 1.3),
      (rng() - 0.5) * tank.depth * 0.5,
    );

    const finMaterial = assets.fishFin.get(species.id);
    const bodyMaterial = assets.fishBody.get(species.id);
    if (!finMaterial || !bodyMaterial) throw new Error(`Missing fish materials: ${species.id}`);
    const baseScale = species.baseScale;
    this.group.scale.setScalar(baseScale * species.adultScale * 0.62);
    this.group.add(this.fineDetails);

    const body = new THREE.Mesh(bodyGeometry(species.shape), bodyMaterial);
    body.castShadow = true;
    this.bodyMesh = body;
    this.bodyBasePositions = new Float32Array(body.geometry.attributes.position.array);
    this.group.add(body);

    const tailStation = BODY_PROFILES[species.shape][0][0];
    this.tailPivot.position.x = tailStation + 0.06;
    const tail = new THREE.Mesh(tailGeometry(species.id), finMaterial);
    tail.castShadow = true;
    this.tailPivot.add(tail);
    this.group.add(this.tailPivot);

    const dorsal = new THREE.Mesh(dorsalGeometry(species), finMaterial);
    dorsal.position.set(-0.02, 0, 0);
    dorsal.castShadow = true;
    this.group.add(dorsal);

    const anal = new THREE.Mesh(analGeometry(species), finMaterial);
    anal.position.set(-0.04, 0, 0);
    this.group.add(anal);

    const pectoralDepth = bodyMetricsAt(species.shape, 0.14).depth * 0.92;
    const pectoralGeometryInstance = pectoralGeometry();
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.14, -0.03, side * pectoralDepth);
      pivot.rotation.x = -side * 0.95;
      const fin = new THREE.Mesh(pectoralGeometryInstance, finMaterial);
      fin.castShadow = true;
      pivot.add(fin);
      this.pectoralPivots.push(pivot);
      this.group.add(pivot);
      this.addEye(side);
      this.addGill(side);
      this.addLateralLine(side);
    }

    this.chooseTarget(rng);
    this.restCooldown = this.initialRestDelay(rng);
  }

  update(
    deltaSeconds: number,
    elapsedSeconds: number,
    speed: number,
    nearestFood?: FoodPelletState,
    schoolNeighbors?: readonly SchoolingAgent[],
    decor: readonly DecorPlacementState[] = [],
    daylight = 1,
  ): string | null {
    if (deltaSeconds <= 0) return null;
    this.restCooldown = Math.max(0, this.restCooldown - deltaSeconds * (0.85 + (1 - daylight) * 0.9));
    if (nearestFood) {
      this.feedingExcitement = Math.min(1, this.feedingExcitement + 0.35 + deltaSeconds * 4);
      if (this.resting) this.wake(false);
    } else {
      this.feedingExcitement *= Math.exp(-deltaSeconds * 0.65);
      if (this.feedingExcitement < 0.01) this.feedingExcitement = 0;
      if (this.resting) {
        this.restRemaining -= deltaSeconds;
        if (this.restRemaining <= 0) this.wake(true);
      } else if (this.restCooldown <= 0) {
        this.beginRest(decor);
      }
    }

    if (!this.resting) {
      this.retargetIn -= deltaSeconds;
      if (this.retargetIn <= 0 && !nearestFood) {
        this.chooseTarget(this.random);
      }
    }

    if (nearestFood) {
      this.target.set(nearestFood.x, nearestFood.y, nearestFood.z);
      if (this.tryConsumeFood(nearestFood)) {
        this.feedingExcitement = Math.max(this.feedingExcitement, 0.9);
        this.chooseTarget(this.random);
        return nearestFood.id;
      }
    } else if (this.resting) {
      if (this.species.behavior !== 'schooling') this.target.copy(this.restAnchor);
    } else if (this.group.position.distanceToSquared(this.target) < 0.04) {
      this.chooseTarget(this.random);
    }

    this.wanderDirection.copy(this.target).sub(this.group.position).normalize();
    const restSpeedFactor = this.resting ? 0.22 : 1;
    const feedingBoost = 1 + this.feedingExcitement * 1.05;
    const feedingDart = 1 + this.feedingExcitement * Math.sin(elapsedSeconds * 8.5 + this.phase) * 0.07;
    const swimSpeed = speed * feedingBoost * feedingDart;
    if (this.species.behavior === 'schooling' && schoolNeighbors) {
      calculateSchoolingSteering(
        this.group.position,
        schoolNeighbors,
        this,
        decor,
        this.tank,
        this.steering,
      );
      const schoolingWeight = this.resting ? 1 : nearestFood ? 0.25 : 1;
      this.desiredVelocity
        .copy(this.wanderDirection)
        .multiplyScalar(this.resting ? 0.12 : nearestFood ? 0.95 : 0.48)
        .addScaledVector(this.steering, schoolingWeight)
        .normalize()
        .multiplyScalar(swimSpeed * restSpeedFactor);
    } else if (this.resting && this.group.position.distanceToSquared(this.restAnchor) < 0.012) {
      this.desiredVelocity.set(0, 0, 0);
    } else {
      this.desiredVelocity.copy(this.wanderDirection).multiplyScalar(swimSpeed * restSpeedFactor);
    }
    const turnResponse = this.resting ? 2.8 : 1.8 + this.feedingExcitement * 3.2;
    this.velocity.lerp(this.desiredVelocity, 1 - Math.exp(-deltaSeconds * turnResponse));
    this.group.position.addScaledVector(this.velocity, deltaSeconds);
    this.group.position.x = THREE.MathUtils.clamp(this.group.position.x, -this.tank.width / 2 + 0.45, this.tank.width / 2 - 0.45);
    this.group.position.y = THREE.MathUtils.clamp(this.group.position.y, 0.45, this.tank.height - 0.35);
    this.group.position.z = THREE.MathUtils.clamp(this.group.position.z, -this.tank.depth / 2 + 0.3, this.tank.depth / 2 - 0.3);

    const targetAngle = Math.atan2(-this.velocity.z, this.velocity.x);
    const angleDifference = Math.atan2(
      Math.sin(targetAngle - this.turnAngle),
      Math.cos(targetAngle - this.turnAngle),
    );
    this.turnAngle += angleDifference * Math.min(1, deltaSeconds * (5 + this.feedingExcitement * 2));
    this.group.rotation.y = this.turnAngle;
    const swim = elapsedSeconds * (6.5 + swimSpeed * 3) + this.phase;
    const tailAmplitude = this.resting ? 0.035 : 0.24 + Math.min(0.25, swimSpeed * 0.42);
    const finAmplitude = this.resting ? 0.045 : 0.24;
    this.tailPivot.rotation.y = Math.sin(swim) * tailAmplitude;
    this.tailPivot.rotation.z = Math.sin(swim * 0.5) * (this.resting ? 0.008 : 0.035);
    for (let index = 0; index < this.pectoralPivots.length; index += 1) {
      const side = index === 0 ? -1 : 1;
      this.pectoralPivots[index].rotation.x = -side * (0.85 + Math.sin(swim * 1.35 + index) * finAmplitude);
    }
    this.animateBody(swim, tailAmplitude);
    return null;
  }

  tryConsumeFood(food: FoodPelletState, radiusSquared = 0.075): boolean {
    const centerDx = food.x - this.group.position.x;
    const centerDy = food.y - this.group.position.y;
    const centerDz = food.z - this.group.position.z;
    if (centerDx * centerDx + centerDy * centerDy + centerDz * centerDz <= radiusSquared) return true;

    const mouthOffset = (this.species.shape === 'corydoras' ? 0.54 : 0.48) * this.group.scale.x;
    const mouthX = this.group.position.x + Math.cos(this.turnAngle) * mouthOffset;
    const mouthZ = this.group.position.z - Math.sin(this.turnAngle) * mouthOffset;
    const dx = food.x - mouthX;
    const dy = food.y - this.group.position.y;
    const dz = food.z - mouthZ;
    return dx * dx + dy * dy + dz * dz <= radiusSquared * 0.6;
  }

  setGrowthScale(scale: number): void {
    this.group.scale.setScalar(this.species.baseScale * scale);
  }

  setDetailLevel(detailed: boolean): void {
    this.fineDetails.visible = detailed;
  }

  clearFeedingResponse(): void {
    this.feedingExcitement = 0;
  }

  stabilizeVisuals(): void {
    this.tailPivot.rotation.set(0, 0, 0);
    for (let index = 0; index < this.pectoralPivots.length; index += 1) {
      this.pectoralPivots[index].rotation.x = index === 0 ? 0.85 : -0.85;
    }
    this.animateBody(this.phase, 0);
  }

  reset(rng: () => number): void {
    this.random = rng;
    this.phase = rng() * Math.PI * 2;
    this.turnAngle = 0;
    this.group.rotation.y = 0;
    this.group.position.set(
      (rng() - 0.5) * this.tank.width * 0.55,
      this.species.behavior === 'bottom'
        ? 0.4 + rng() * 0.3
        : 0.65 + rng() * (this.tank.height - 1.3),
      (rng() - 0.5) * this.tank.depth * 0.5,
    );
    this.velocity.set(0, 0, 0);
    this.resting = false;
    this.restRemaining = 0;
    this.feedingExcitement = 0;
    this.setGrowthScale(this.species.adultScale * 0.62);
    this.chooseTarget(rng);
    this.restCooldown = this.initialRestDelay(rng);
    this.stabilizeVisuals();
  }

  dispose(): void {
    disposeObject3D(this.group, false);
  }

  private animateBody(swim: number, amplitude: number): void {
    if (!this.bodyMesh || !this.bodyBasePositions) return;
    const positions = this.bodyMesh.geometry.attributes.position as THREE.BufferAttribute;
    const base = this.bodyBasePositions;
    const bend = amplitude * 0.12;
    const wave = Math.sin(swim - 0.8);
    for (let index = 0; index < positions.count; index += 1) {
      const offset = index * 3;
      const x = base[offset];
      const rearFactor = THREE.MathUtils.clamp((0.18 - x) / 0.76, 0, 1);
      positions.setZ(index, base[offset + 2] + wave * bend * rearFactor * rearFactor);
    }
    positions.needsUpdate = true;
    const tailFactor = THREE.MathUtils.clamp((0.18 - this.tailPivot.position.x) / 0.76, 0, 1);
    this.tailPivot.position.z = wave * bend * tailFactor * tailFactor;
  }

  private addEye(side: number): void {
    const eyeDepth = bodyMetricsAt(this.species.shape, 0.35).depth * 0.9;
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 8), this.assets.eye);
    eye.position.set(0.35, 0.062, side * eyeDepth);
    this.group.add(eye);

    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.017, 10, 6),
      this.assets.iris,
    );
    iris.scale.z = 0.35;
    iris.position.set(0.357, 0.063, side * (eyeDepth + 0.021));
    this.fineDetails.add(iris);

    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(0.0105, 10, 6),
      this.assets.eye,
    );
    pupil.scale.z = 0.4;
    pupil.position.set(0.359, 0.063, side * (eyeDepth + 0.025));
    this.fineDetails.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), this.assets.eyeGlint);
    glint.position.set(0.363, 0.072, side * (eyeDepth + 0.029));
    this.fineDetails.add(glint);
  }

  private addGill(side: number): void {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index <= 12; index += 1) {
      const angle = -1.1 + index / 12 * 2.2;
      const x = 0.22 + Math.cos(angle) * 0.035;
      const y = 0.01 + Math.sin(angle) * 0.085;
      points.push(new THREE.Vector3(x, y, side * (surfaceDepthAt(this.species.shape, x, y) + 0.004)));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    this.fineDetails.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, 0.003, 4, false),
      this.assets.fishLine,
    ));
  }

  private addLateralLine(side: number): void {
    const points = [
      [-0.35, 0.03],
      [-0.05, 0.04],
      [0.19, 0.035],
    ].map(([x, y]) => new THREE.Vector3(
      x,
      y,
      side * (surfaceDepthAt(this.species.shape, x, y) + 0.003),
    ));
    const curve = new THREE.CatmullRomCurve3(points);
    this.fineDetails.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.0025, 4, false),
      this.assets.fishLine,
    ));
  }

  private initialRestDelay(rng: () => number): number {
    if (this.species.behavior === 'bottom') return 4 + rng() * 4;
    if (this.species.behavior === 'shy') return 5 + rng() * 5;
    if (this.species.behavior === 'schooling') return 10 + rng() * 6;
    return 7 + rng() * 5;
  }

  private nextRestCooldown(rng: () => number): number {
    if (this.species.behavior === 'bottom') return 16 + rng() * 10;
    if (this.species.behavior === 'shy') return 20 + rng() * 12;
    if (this.species.behavior === 'schooling') return 18 + rng() * 12;
    return 18 + rng() * 10;
  }

  private beginRest(decor: readonly DecorPlacementState[]): void {
    this.resting = true;
    if (this.species.behavior === 'schooling') {
      this.restRemaining = 4 + this.random() * 3;
      return;
    }

    const shelters = decor.filter((item) => item.kind === 'plant' || item.kind === 'anubias');
    const prefersShelter = this.species.behavior === 'shy' || this.species.behavior === 'calm';
    const restHeight = this.species.behavior === 'bottom'
      ? 0.48
      : this.species.behavior === 'shy' ? 0.78 : 0.66;
    this.restAnchor.copy(this.group.position);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      let x: number;
      let z: number;
      if (prefersShelter && shelters.length > 0 && attempt < 6) {
        const shelter = shelters[Math.floor(this.random() * shelters.length)];
        const definition = DECOR_DEFINITIONS[shelter.kind];
        x = shelter.x + (this.random() - 0.5) * (definition.width + 0.8);
        z = shelter.z + (this.random() - 0.5) * (definition.depth + 0.8);
      } else {
        x = this.group.position.x + (this.random() - 0.5) * 1.4;
        z = this.group.position.z + (this.random() - 0.5) * 1.4;
      }
      x = THREE.MathUtils.clamp(x, -this.tank.width / 2 + 0.55, this.tank.width / 2 - 0.55);
      z = THREE.MathUtils.clamp(z, -this.tank.depth / 2 + 0.4, this.tank.depth / 2 - 0.4);
      if (!this.isClearRestSpot(x, z, decor)) continue;
      this.restAnchor.set(x, restHeight, z);
      break;
    }
    const baseDuration = this.species.behavior === 'bottom' ? 9 : this.species.behavior === 'shy' ? 8 : 7;
    this.restRemaining = baseDuration + this.random() * 4;
  }

  private isClearRestSpot(x: number, z: number, decor: readonly DecorPlacementState[]): boolean {
    for (const item of decor) {
      if (item.kind === 'plant' || item.kind === 'anubias') continue;
      const definition = DECOR_DEFINITIONS[item.kind];
      const dx = x - item.x;
      const dz = z - item.z;
      const cosine = Math.cos(item.rotation);
      const sine = Math.sin(item.rotation);
      const localX = cosine * dx - sine * dz;
      const localZ = sine * dx + cosine * dz;
      const radiusX = definition.width / 2 + 0.2;
      const radiusZ = definition.depth / 2 + 0.2;
      if (Math.hypot(localX / radiusX, localZ / radiusZ) < 1) return false;
    }
    return true;
  }

  private wake(retarget: boolean): void {
    this.resting = false;
    this.restRemaining = 0;
    this.restCooldown = this.nextRestCooldown(this.random);
    if (retarget) this.chooseTarget(this.random);
  }

  private chooseTarget(rng: () => number): void {
    const bottom = this.species.behavior === 'bottom';
    const shy = this.species.behavior === 'shy';
    this.target.set(
      (rng() - 0.5) * (this.tank.width - 1.1),
      bottom
        ? 0.34 + rng() * 0.3
        : (shy ? 0.85 : 0.55) + rng() * (this.tank.height - (shy ? 1.65 : 1.1)),
      (rng() - 0.5) * (this.tank.depth - 0.7),
    );
    this.retargetIn = 2.5 + rng() * 3.5;
  }
}
