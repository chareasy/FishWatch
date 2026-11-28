import * as THREE from 'three';
import type { AquariumAssets } from '../assets/AquariumAssets';
import { DECOR_DEFINITIONS } from '../game/config';
import type { FishSpeciesDefinition, TankDefinition } from '../game/config';
import type { DecorPlacementState, FoodPelletState } from '../game/types';
import { calculateSchoolingSteering } from '../systems/Schooling';
import type { SchoolingAgent } from '../systems/Schooling';
import { disposeObject3D } from '../utils/dispose';

function bodyGeometry(shape: FishSpeciesDefinition['shape']): THREE.BufferGeometry {
  const profiles: Record<FishSpeciesDefinition['shape'], Array<[number, number]>> = {
    guppy: [[0.015, -0.53], [0.07, -0.47], [0.15, -0.34], [0.21, -0.12], [0.22, 0.08], [0.18, 0.28], [0.1, 0.44], [0.025, 0.53]],
    danio: [[0.012, -0.55], [0.055, -0.48], [0.11, -0.33], [0.15, -0.1], [0.145, 0.12], [0.1, 0.32], [0.045, 0.48], [0.012, 0.55]],
    tetra: [[0.014, -0.47], [0.07, -0.4], [0.15, -0.24], [0.19, -0.02], [0.17, 0.2], [0.1, 0.37], [0.025, 0.47]],
    rasbora: [[0.012, -0.5], [0.06, -0.43], [0.13, -0.28], [0.165, -0.06], [0.16, 0.14], [0.12, 0.34], [0.055, 0.46], [0.012, 0.5]],
    corydoras: [[0.018, -0.62], [0.075, -0.55], [0.14, -0.4], [0.185, -0.18], [0.2, 0.08], [0.18, 0.3], [0.12, 0.48], [0.045, 0.58], [0.014, 0.61]],
  };
  const points = profiles[shape].map(([radius, length]) => new THREE.Vector2(radius, length));
  const geometry = new THREE.LatheGeometry(points, 24);
  geometry.rotateZ(-Math.PI / 2);
  const positions = geometry.attributes.position;
  const uvs = geometry.attributes.uv;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxRadius = 0;
  for (let index = 0; index < positions.count; index += 1) {
    minX = Math.min(minX, positions.getX(index));
    maxX = Math.max(maxX, positions.getX(index));
    maxRadius = Math.max(maxRadius, Math.hypot(positions.getY(index), positions.getZ(index)));
  }
  for (let index = 0; index < positions.count; index += 1) {
    uvs.setXY(
      index,
      (positions.getX(index) - minX) / (maxX - minX),
      THREE.MathUtils.clamp(0.5 + positions.getY(index) / (maxRadius * 2), 0, 1),
    );
  }
  uvs.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function tailGeometry(speciesId: FishSpeciesDefinition['id']): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.04, 0.045);
  if (speciesId === 'guppy') {
    shape.bezierCurveTo(-0.16, 0.13, -0.43, 0.36, -0.49, 0.31);
    shape.bezierCurveTo(-0.42, 0.12, -0.42, -0.12, -0.49, -0.31);
    shape.bezierCurveTo(-0.4, -0.35, -0.14, -0.13, 0.04, -0.045);
  } else if (speciesId === 'peppered-corydoras') {
    shape.quadraticCurveTo(-0.17, 0.12, -0.32, 0.18);
    shape.quadraticCurveTo(-0.25, 0.01, -0.32, -0.18);
    shape.quadraticCurveTo(-0.16, -0.12, 0.04, -0.045);
  } else {
    shape.quadraticCurveTo(-0.24, 0.16, -0.43, 0.25);
    shape.quadraticCurveTo(-0.34, 0.02, -0.43, -0.25);
    shape.quadraticCurveTo(-0.22, -0.15, 0.04, -0.045);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 12);
}

function dorsalGeometry(speciesId: FishSpeciesDefinition['id']): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.23, 0);
  if (speciesId === 'guppy') {
    shape.quadraticCurveTo(-0.02, 0.34, -0.35, 0.27);
    shape.quadraticCurveTo(-0.3, 0.08, -0.4, 0);
  } else {
    shape.quadraticCurveTo(-0.03, 0.22, -0.3, 0.17);
    shape.lineTo(-0.34, 0);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 10);
}

function pectoralGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(-0.12, -0.03, -0.24, -0.14);
  shape.quadraticCurveTo(-0.13, -0.2, 0.025, -0.035);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 8);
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
    body.scale.set(1, species.bodyHeight, species.bodyWidth);
    body.castShadow = true;
    this.group.add(body);

    this.tailPivot.position.x = species.shape === 'corydoras' ? -0.59 : -0.47;
    const tail = new THREE.Mesh(tailGeometry(species.id), finMaterial);
    tail.castShadow = true;
    this.tailPivot.add(tail);
    this.group.add(this.tailPivot);

    const dorsal = new THREE.Mesh(dorsalGeometry(species.id), finMaterial);
    dorsal.position.set(-0.03, 0.18, 0);
    dorsal.castShadow = true;
    this.group.add(dorsal);

    const pelvic = new THREE.Mesh(pectoralGeometry(), finMaterial);
    pelvic.position.set(-0.12, -0.15, 0);
    pelvic.rotation.z = Math.PI;
    this.group.add(pelvic);

    const pectoralGeometryInstance = pectoralGeometry();
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.19, -0.015, side * 0.135);
      pivot.rotation.x = side * 0.85;
      const fin = new THREE.Mesh(pectoralGeometryInstance, finMaterial);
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
      this.pectoralPivots[index].rotation.x = side * (0.85 + Math.sin(swim * 1.35 + index) * finAmplitude);
    }
    return null;
  }

  tryConsumeFood(food: FoodPelletState, radiusSquared = 0.075): boolean {
    const dx = food.x - this.group.position.x;
    const dy = food.y - this.group.position.y;
    const dz = food.z - this.group.position.z;
    return dx * dx + dy * dy + dz * dz <= radiusSquared;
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
      this.pectoralPivots[index].rotation.x = index === 0 ? -0.85 : 0.85;
    }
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

  private addEye(side: number): void {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), this.assets.eye);
    eye.position.set(0.36, 0.065, side * 0.12);
    this.group.add(eye);

    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(0.021, 10, 6),
      this.assets.iris,
    );
    iris.scale.z = 0.35;
    iris.position.set(0.368, 0.066, side * 0.148);
    this.fineDetails.add(iris);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 4), this.assets.eyeGlint);
    glint.position.set(0.376, 0.077, side * 0.158);
    this.fineDetails.add(glint);
  }

  private addGill(side: number): void {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index <= 12; index += 1) {
      const angle = -1.15 + index / 12 * 2.3;
      points.push(new THREE.Vector3(
        0.25 + Math.cos(angle) * 0.045,
        0.015 + Math.sin(angle) * 0.105,
        side * (0.135 + Math.sin(angle) * 0.008),
      ));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    this.fineDetails.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, 0.004, 4, false),
      this.assets.driftwood,
    ));
  }

  private addLateralLine(side: number): void {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.3, 0.045, side * 0.11),
      new THREE.Vector3(-0.05, 0.058, side * 0.147),
      new THREE.Vector3(0.2, 0.05, side * 0.135),
    ]);
    this.fineDetails.add(new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.0035, 4, false),
      this.assets.plantStem,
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
