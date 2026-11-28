import * as THREE from 'three';
import type { AquariumAssets } from '../assets/AquariumAssets';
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

  private readonly target = new THREE.Vector3();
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
  }

  update(
    deltaSeconds: number,
    elapsedSeconds: number,
    speed: number,
    nearestFood?: FoodPelletState,
    schoolNeighbors?: readonly SchoolingAgent[],
    decor: readonly DecorPlacementState[] = [],
  ): string | null {
    if (deltaSeconds <= 0) return null;
    this.retargetIn -= deltaSeconds;
    if (this.retargetIn <= 0 && !nearestFood) {
      this.chooseTarget(this.random);
    }

    if (nearestFood) {
      this.target.set(nearestFood.x, nearestFood.y, nearestFood.z);
      if (this.tryConsumeFood(nearestFood)) {
        this.chooseTarget(this.random);
        return nearestFood.id;
      }
    } else if (this.group.position.distanceToSquared(this.target) < 0.04) {
      this.chooseTarget(this.random);
    }

    this.wanderDirection.copy(this.target).sub(this.group.position).normalize();
    if (this.species.behavior === 'schooling' && schoolNeighbors) {
      calculateSchoolingSteering(
        this.group.position,
        schoolNeighbors,
        this,
        decor,
        this.tank,
        this.steering,
      );
      const schoolingWeight = nearestFood ? 0.38 : 1;
      this.desiredVelocity
        .copy(this.wanderDirection)
        .multiplyScalar(nearestFood ? 0.82 : 0.48)
        .addScaledVector(this.steering, schoolingWeight)
        .normalize()
        .multiplyScalar(speed);
    } else {
      this.desiredVelocity.copy(this.wanderDirection).multiplyScalar(speed);
    }
    this.velocity.lerp(this.desiredVelocity, 1 - Math.exp(-deltaSeconds * 1.8));
    this.group.position.addScaledVector(this.velocity, deltaSeconds);
    this.group.position.x = THREE.MathUtils.clamp(this.group.position.x, -this.tank.width / 2 + 0.45, this.tank.width / 2 - 0.45);
    this.group.position.y = THREE.MathUtils.clamp(this.group.position.y, 0.45, this.tank.height - 0.35);
    this.group.position.z = THREE.MathUtils.clamp(this.group.position.z, -this.tank.depth / 2 + 0.3, this.tank.depth / 2 - 0.3);

    const targetAngle = Math.atan2(-this.velocity.z, this.velocity.x);
    const angleDifference = Math.atan2(
      Math.sin(targetAngle - this.turnAngle),
      Math.cos(targetAngle - this.turnAngle),
    );
    this.turnAngle += angleDifference * Math.min(1, deltaSeconds * 5);
    this.group.rotation.y = this.turnAngle;
    const swim = elapsedSeconds * (6.5 + speed * 3) + this.phase;
    this.tailPivot.rotation.y = Math.sin(swim) * (0.24 + Math.min(0.25, speed * 0.42));
    this.tailPivot.rotation.z = Math.sin(swim * 0.5) * 0.035;
    for (let index = 0; index < this.pectoralPivots.length; index += 1) {
      const side = index === 0 ? -1 : 1;
      this.pectoralPivots[index].rotation.x = side * (0.85 + Math.sin(swim * 1.35 + index) * 0.24);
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
    this.setGrowthScale(this.species.adultScale * 0.62);
    this.chooseTarget(rng);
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
