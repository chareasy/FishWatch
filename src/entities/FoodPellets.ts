import * as THREE from 'three';
import type { FoodPelletState } from '../game/types';
import { disposeObject3D } from '../utils/dispose';

const MAX_PELLETS = 24;

export class FoodPellets {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 6, 4),
      new THREE.MeshStandardMaterial({ color: '#c89b5d', roughness: 0.88 }),
      MAX_PELLETS,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.mesh);
  }

  sync(pellets: readonly FoodPelletState[]): void {
    this.mesh.count = Math.min(pellets.length, MAX_PELLETS);
    for (let index = 0; index < this.mesh.count; index += 1) {
      const pellet = pellets[index];
      const scale = 0.7 + 0.3 * pellet.lifeSeconds / pellet.maxLifeSeconds;
      this.transform.position.set(pellet.x, pellet.y, pellet.z);
      this.transform.scale.setScalar(scale);
      this.transform.updateMatrix();
      this.mesh.setMatrixAt(index, this.transform.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    disposeObject3D(this.group);
  }
}
