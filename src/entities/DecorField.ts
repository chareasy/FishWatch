import * as THREE from 'three';
import { DECOR_DEFINITIONS } from '../game/config';
import type { DecorKind } from '../game/config';
import type { DecorPlacementState } from '../game/types';
import { disposeObject3D } from '../utils/dispose';

interface DecorVisual {
  object: THREE.Group;
  phase: number;
  sways: boolean;
}

export class DecorField {
  readonly group = new THREE.Group();
  private readonly visuals = new Map<string, DecorVisual>();
  private readonly selection: THREE.Mesh;
  private ghostMaterial: THREE.MeshBasicMaterial | null = null;
  private ghost: THREE.Group | null = null;
  private ghostKind: DecorKind | null = null;
  private reducedMotion = false;

  constructor() {
    this.selection = new THREE.Mesh(
      new THREE.RingGeometry(0.43, 0.49, 32),
      new THREE.MeshBasicMaterial({ color: '#c4dda9', transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.position.y = 0.14;
    this.selection.visible = false;
    this.group.add(this.selection);
  }

  sync(decor: readonly DecorPlacementState[], selectedId: string | null): void {
    const ids = new Set(decor.map((item) => item.id));
    for (const [id, visual] of this.visuals) {
      if (!ids.has(id)) {
        this.group.remove(visual.object);
        disposeObject3D(visual.object);
        this.visuals.delete(id);
      }
    }
    for (const item of decor) {
      let visual = this.visuals.get(item.id);
      if (!visual) {
        const object = this.createDecor(item.kind);
        object.userData.decorId = item.id;
        object.traverse((child) => { child.userData.decorId = item.id; });
        visual = { object, phase: item.x + item.z, sways: item.kind === 'plant' };
        this.visuals.set(item.id, visual);
        this.group.add(object);
      }
      visual.object.position.set(item.x, 0.1, item.z);
      visual.object.rotation.y = item.rotation;
    }
    this.setSelection(selectedId);
  }

  setSelection(id: string | null): void {
    const visual = id ? this.visuals.get(id) : undefined;
    this.selection.visible = Boolean(visual);
    if (!visual) return;
    this.selection.position.x = visual.object.position.x;
    this.selection.position.z = visual.object.position.z;
    const definition = DECOR_DEFINITIONS[visual.object.userData.decorKind as DecorKind];
    this.selection.scale.set(definition.width, definition.depth, 1);
  }

  showGhost(kind: DecorKind | null, x: number, z: number, rotation: number, valid: boolean): void {
    if (kind !== this.ghostKind) {
      if (this.ghost) {
        this.group.remove(this.ghost);
        disposeObject3D(this.ghost);
      }
      this.ghostKind = kind;
      this.ghost = kind ? this.createDecor(kind) : null;
      this.ghostMaterial = kind ? new THREE.MeshBasicMaterial({
        color: '#a9c8a1',
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      }) : null;
      if (this.ghost && this.ghostMaterial) {
        const material = this.ghostMaterial;
        this.ghost.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.material) {
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const oldMaterial of materials) oldMaterial.dispose();
            mesh.material = material;
          }
        });
        this.group.add(this.ghost);
      }
    }
    if (!this.ghost || !this.ghostMaterial) return;
    this.ghost.visible = true;
    this.ghost.position.set(x, 0.1, z);
    this.ghost.rotation.y = rotation;
    this.ghostMaterial.color.set(valid ? '#a9c8a1' : '#d98272');
  }

  hideGhost(): void {
    if (this.ghost) this.ghost.visible = false;
  }

  decorIdFromObject(object: THREE.Object3D): string | null {
    let current: THREE.Object3D | null = object;
    while (current) {
      if (typeof current.userData.decorId === 'string') return current.userData.decorId;
      current = current.parent;
    }
    return null;
  }

  update(elapsedSeconds: number): void {
    if (this.reducedMotion) return;
    for (const visual of this.visuals.values()) {
      if (visual.sways) {
        visual.object.rotation.z = Math.sin(elapsedSeconds * 0.7 + visual.phase) * 0.018;
      }
    }
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      for (const visual of this.visuals.values()) visual.object.rotation.z = 0;
      if (this.ghost) this.ghost.rotation.z = 0;
    }
  }

  dispose(): void {
    disposeObject3D(this.group);
  }

  private createDecor(kind: DecorKind): THREE.Group {
    const group = new THREE.Group();
    group.userData.decorKind = kind;
    const definition = DECOR_DEFINITIONS[kind];
    const material = new THREE.MeshStandardMaterial({ color: definition.color, roughness: 0.88 });

    if (kind === 'rock') {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(definition.width * 0.55, 1), material);
      rock.position.y = definition.height * 0.35;
      rock.scale.set(1, definition.height / definition.width, 0.82);
      rock.rotation.set(0.12, 0.3, 0.08);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    } else if (kind === 'driftwood') {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, definition.width, 8), material);
      branch.rotation.z = Math.PI / 2 - 0.18;
      branch.position.y = definition.height * 0.32;
      branch.castShadow = true;
      group.add(branch);
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, definition.height * 0.65, 7), material);
      fork.position.set(0.2, definition.height * 0.5, 0);
      fork.rotation.z = -0.65;
      fork.castShadow = true;
      group.add(fork);
    } else {
      const stemMaterial = new THREE.MeshStandardMaterial({ color: '#496d43', roughness: 0.8 });
      const leafMaterial = new THREE.MeshStandardMaterial({
        color: definition.color,
        roughness: 0.76,
        side: THREE.DoubleSide,
      });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, definition.height, 6), stemMaterial);
      stem.position.y = definition.height / 2;
      group.add(stem);
      for (let level = 0; level < 4; level += 1) {
        const side = level % 2 === 0 ? -1 : 1;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), leafMaterial);
        leaf.scale.set(0.42, 1.5, 0.12);
        leaf.position.set(side * 0.12, definition.height * (0.3 + level * 0.17), 0);
        leaf.rotation.z = side * 0.72;
        group.add(leaf);
      }
      material.dispose();
    }
    return group;
  }
}
