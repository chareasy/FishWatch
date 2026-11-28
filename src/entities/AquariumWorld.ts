import * as THREE from 'three';
import type { TankDefinition } from '../game/config';
import { disposeObject3D } from '../utils/dispose';

interface SwayingPlant {
  mesh: THREE.Object3D;
  phase: number;
  baseRotation: number;
}

export class AquariumWorld {
  readonly group = new THREE.Group();

  private readonly waterSurface: THREE.Mesh;
  private readonly plants: SwayingPlant[] = [];
  private reducedMotion = false;

  constructor(private readonly tank: TankDefinition) {
    this.group.add(this.createRoomFloor());
    this.group.add(this.createTankFrame());
    this.group.add(this.createSubstrate());
    this.group.add(this.createWater());
    this.waterSurface = this.createWaterSurface();
    this.group.add(this.waterSurface);
    this.createHardscape();
    this.createPlants();
  }

  update(elapsedSeconds: number): void {
    if (this.reducedMotion) return;
    this.waterSurface.position.y = this.tank.height - 0.12 + Math.sin(elapsedSeconds * 0.8) * 0.006;
    for (const plant of this.plants) {
      plant.mesh.rotation.z = plant.baseRotation + Math.sin(elapsedSeconds * 0.7 + plant.phase) * 0.018;
    }
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      this.waterSurface.position.y = this.tank.height - 0.12;
      for (const plant of this.plants) plant.mesh.rotation.z = plant.baseRotation;
    }
  }

  dispose(): void {
    disposeObject3D(this.group);
  }

  private createRoomFloor(): THREE.Mesh {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({ color: '#16201f', roughness: 0.92 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.2;
    floor.receiveShadow = true;
    return floor;
  }

  private createTankFrame(): THREE.Group {
    const frame = new THREE.Group();
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#b9d8d1',
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const backMaterial = glassMaterial.clone();
    backMaterial.opacity = 0.14;
    const frontMaterial = glassMaterial.clone();
    frontMaterial.opacity = 0.035;

    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width, this.tank.height),
      backMaterial,
    );
    back.position.set(0, this.tank.height / 2, -this.tank.depth / 2);
    frame.add(back);

    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width, this.tank.height),
      frontMaterial,
    );
    front.position.set(0, this.tank.height / 2, this.tank.depth / 2);
    frame.add(front);

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(this.tank.depth, this.tank.height),
        glassMaterial,
      );
      panel.rotation.y = Math.PI / 2;
      panel.position.set(side * this.tank.width / 2, this.tank.height / 2, 0);
      frame.add(panel);
    }

    const rimMaterial = new THREE.MeshStandardMaterial({
      color: '#273331',
      roughness: 0.38,
      metalness: 0.55,
    });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width + 0.18, 0.16, this.tank.depth + 0.18),
      rimMaterial,
    );
    base.position.y = -0.08;
    base.castShadow = true;
    base.receiveShadow = true;
    frame.add(base);

    const longRimGeometry = new THREE.BoxGeometry(this.tank.width + 0.14, 0.07, 0.07);
    const shortRimGeometry = new THREE.BoxGeometry(0.07, 0.07, this.tank.depth + 0.14);
    for (const z of [-this.tank.depth / 2, this.tank.depth / 2]) {
      const rim = new THREE.Mesh(longRimGeometry, rimMaterial);
      rim.position.set(0, this.tank.height, z);
      frame.add(rim);
    }
    for (const x of [-this.tank.width / 2, this.tank.width / 2]) {
      const rim = new THREE.Mesh(shortRimGeometry, rimMaterial);
      rim.position.set(x, this.tank.height, 0);
      frame.add(rim);
    }

    return frame;
  }

  private createSubstrate(): THREE.Mesh {
    const substrate = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width - 0.12, 0.14, this.tank.depth - 0.12),
      new THREE.MeshStandardMaterial({ color: '#82765d', roughness: 0.96 }),
    );
    substrate.position.y = 0.02;
    substrate.receiveShadow = true;
    return substrate;
  }

  private createWater(): THREE.Mesh {
    const water = new THREE.Mesh(
      new THREE.BoxGeometry(this.tank.width - 0.1, this.tank.height - 0.18, this.tank.depth - 0.1),
      new THREE.MeshPhysicalMaterial({
        color: '#477d76',
        roughness: 0.18,
        metalness: 0,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    water.position.y = this.tank.height / 2;
    return water;
  }

  private createWaterSurface(): THREE.Mesh {
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(this.tank.width - 0.1, this.tank.depth - 0.1),
      new THREE.MeshPhysicalMaterial({
        color: '#9bc1b8',
        roughness: 0.12,
        metalness: 0.08,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = this.tank.height - 0.12;
    return surface;
  }

  private createHardscape(): void {
    const rockMaterial = new THREE.MeshStandardMaterial({ color: '#5e6257', roughness: 0.94 });
    const rockPositions = [
      [-1.9, 0.28, -0.72, 0.55],
      [-1.45, 0.2, -0.55, 0.38],
      [1.65, 0.24, -0.8, 0.46],
    ] as const;
    for (const [x, y, z, scale] of rockPositions) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(scale, 1), rockMaterial);
      rock.position.set(x, y, z);
      rock.scale.y = 0.72;
      rock.rotation.set(0.2, x, 0.12);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
    }

    const woodMaterial = new THREE.MeshStandardMaterial({ color: '#5d4935', roughness: 0.92 });
    for (const [x, z, rotation] of [[0.75, -0.85, -0.55], [1.2, -0.7, 0.65]] as const) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 1.5, 8), woodMaterial);
      branch.position.set(x, 0.55, z);
      branch.rotation.z = rotation;
      branch.castShadow = true;
      this.group.add(branch);
    }
  }

  private createPlants(): void {
    const stemMaterial = new THREE.MeshStandardMaterial({ color: '#496d43', roughness: 0.8 });
    const leafMaterial = new THREE.MeshStandardMaterial({
      color: '#5f8250',
      roughness: 0.76,
      side: THREE.DoubleSide,
    });
    const clusters = [
      [-2.25, -0.95, 1.1],
      [-1.85, -1.03, 0.82],
      [2.1, -0.9, 1.25],
      [1.72, -1.05, 0.72],
    ] as const;

    for (const [x, z, height] of clusters) {
      const plant = new THREE.Group();
      plant.position.set(x, 0.1, z);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, height, 6), stemMaterial);
      stem.position.y = height / 2;
      plant.add(stem);

      for (let level = 0; level < 4; level += 1) {
        const side = level % 2 === 0 ? -1 : 1;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), leafMaterial);
        leaf.scale.set(0.42, 1.5, 0.12);
        leaf.position.set(side * 0.12, height * (0.3 + level * 0.17), 0);
        leaf.rotation.z = side * 0.72;
        plant.add(leaf);
      }

      this.plants.push({ mesh: plant, phase: x + z, baseRotation: 0 });
      this.group.add(plant);
    }
  }
}
