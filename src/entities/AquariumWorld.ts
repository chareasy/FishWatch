import * as THREE from 'three';
import type { TankDefinition } from '../game/config';
import { disposeObject3D } from '../utils/dispose';

export class AquariumWorld {
  readonly group = new THREE.Group();

  private readonly waterSurface: THREE.Mesh;
  private readonly water: THREE.Mesh<THREE.BoxGeometry, THREE.MeshPhysicalMaterial>;
  private reducedMotion = false;

  constructor(private readonly tank: TankDefinition) {
    this.group.add(this.createRoomFloor());
    this.group.add(this.createTankFrame());
    this.group.add(this.createSubstrate());
    this.water = this.createWater();
    this.group.add(this.water);
    this.waterSurface = this.createWaterSurface();
    this.group.add(this.waterSurface);
  }

  update(elapsedSeconds: number): void {
    if (this.reducedMotion) return;
    this.waterSurface.position.y = this.tank.height - 0.12 + Math.sin(elapsedSeconds * 0.8) * 0.006;
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) this.waterSurface.position.y = this.tank.height - 0.12;
  }

  setWaterQuality(quality: number): void {
    const clarity = THREE.MathUtils.clamp(quality / 100, 0, 1);
    this.water.material.color.set('#476d58').lerp(new THREE.Color('#477d76'), clarity);
    this.water.material.opacity = 0.22 - clarity * 0.1;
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

  private createWater(): THREE.Mesh<THREE.BoxGeometry, THREE.MeshPhysicalMaterial> {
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

}
