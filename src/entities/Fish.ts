import * as THREE from 'three';
import type { FishSpeciesDefinition, TankDefinition } from '../game/config';
import type { FoodPelletState } from '../game/types';
import { disposeObject3D } from '../utils/dispose';

export class Fish {
  readonly group = new THREE.Group();

  private readonly velocity = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly desiredVelocity = new THREE.Vector3();
  private readonly tailPivot = new THREE.Group();
  private random: () => number;
  private phase: number;
  private retargetIn = 0;
  private turnAngle = 0;

  constructor(
    species: FishSpeciesDefinition,
    private readonly tank: TankDefinition,
    rng: () => number,
  ) {
    this.random = rng;
    this.phase = rng() * Math.PI * 2;
    this.group.position.set(
      (rng() - 0.5) * tank.width * 0.55,
      0.65 + rng() * (tank.height - 1.3),
      (rng() - 0.5) * tank.depth * 0.5,
    );

    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: species.bodyColor,
      roughness: 0.48,
      metalness: 0.12,
    });
    const finMaterial = new THREE.MeshStandardMaterial({
      color: species.finColor,
      roughness: 0.58,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: species.accentColor,
      roughness: 0.5,
    });
    const eyeMaterial = new THREE.MeshStandardMaterial({ color: '#101817', roughness: 0.2 });

    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), bodyMaterial);
    body.scale.set(0.55, 0.23, 0.16);
    body.castShadow = true;
    this.group.add(body);

    const accent = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), accentMaterial);
    accent.scale.set(0.34, 0.075, 0.163);
    accent.position.set(0.05, 0.015, 0);
    this.group.add(accent);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 3), finMaterial);
    tail.rotation.z = Math.PI / 2;
    tail.scale.z = 0.35;
    tail.position.x = -0.13;
    this.tailPivot.position.x = -0.48;
    this.tailPivot.add(tail);
    this.group.add(this.tailPivot);

    const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.28, 3), finMaterial);
    dorsalFin.scale.z = 0.25;
    dorsalFin.position.set(-0.05, 0.26, 0);
    this.group.add(dorsalFin);

    const eyeGeometry = new THREE.SphereGeometry(0.027, 8, 6);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeometry, eyeMaterial);
      eye.position.set(0.37, 0.065, side * 0.137);
      this.group.add(eye);
    }

    this.chooseTarget(rng);
  }

  update(
    deltaSeconds: number,
    elapsedSeconds: number,
    speed: number,
    nearestFood?: FoodPelletState,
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

    this.desiredVelocity.copy(this.target).sub(this.group.position).normalize().multiplyScalar(speed);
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
    this.tailPivot.rotation.y = Math.sin(elapsedSeconds * 8 + this.phase) * (0.22 + Math.min(0.24, speed * 0.4));
    return null;
  }

  tryConsumeFood(food: FoodPelletState, radiusSquared = 0.075): boolean {
    const dx = food.x - this.group.position.x;
    const dy = food.y - this.group.position.y;
    const dz = food.z - this.group.position.z;
    return dx * dx + dy * dy + dz * dz <= radiusSquared;
  }

  setGrowthScale(scale: number): void {
    this.group.scale.setScalar(scale);
  }

  stabilizeVisuals(): void {
    this.tailPivot.rotation.y = 0;
  }

  reset(rng: () => number): void {
    this.random = rng;
    this.phase = rng() * Math.PI * 2;
    this.turnAngle = 0;
    this.group.position.set(
      (rng() - 0.5) * this.tank.width * 0.55,
      0.65 + rng() * (this.tank.height - 1.3),
      (rng() - 0.5) * this.tank.depth * 0.5,
    );
    this.velocity.set(0, 0, 0);
    this.setGrowthScale(1);
    this.chooseTarget(rng);
    this.stabilizeVisuals();
  }

  dispose(): void {
    disposeObject3D(this.group);
  }

  private chooseTarget(rng: () => number): void {
    this.target.set(
      (rng() - 0.5) * (this.tank.width - 1.1),
      0.55 + rng() * (this.tank.height - 1.1),
      (rng() - 0.5) * (this.tank.depth - 0.7),
    );
    this.retargetIn = 2.5 + rng() * 3.5;
  }
}
