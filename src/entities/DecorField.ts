import * as THREE from 'three';
import type { AquariumAssets } from '../assets/AquariumAssets';
import { createDecorModel } from '../assets/DecorFactory';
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
  private readonly selectionMaterial: THREE.MeshBasicMaterial;
  private ghostMaterial: THREE.MeshBasicMaterial | null = null;
  private ghost: THREE.Group | null = null;
  private ghostKind: DecorKind | null = null;
  private reducedMotion = false;

  constructor(private readonly assets: AquariumAssets) {
    this.selectionMaterial = new THREE.MeshBasicMaterial({
      color: '#c4dda9', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
    });
    this.selection = new THREE.Mesh(
      new THREE.RingGeometry(0.43, 0.49, 40),
      this.selectionMaterial,
    );
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.position.y = 0.19;
    this.selection.visible = false;
    this.group.add(this.selection);
  }

  sync(decor: readonly DecorPlacementState[], selectedId: string | null): void {
    const ids = new Set(decor.map((item) => item.id));
    for (const [id, visual] of this.visuals) {
      if (!ids.has(id)) {
        this.group.remove(visual.object);
        disposeObject3D(visual.object, false);
        this.visuals.delete(id);
      }
    }
    for (const item of decor) {
      let visual = this.visuals.get(item.id);
      if (!visual) {
        const object = createDecorModel(
          item.kind,
          this.assets,
          Math.floor((item.x + 8) * 1009 + (item.z + 8) * 9176),
        );
        object.userData.decorId = item.id;
        object.traverse((child) => { child.userData.decorId = item.id; });
        const definition = DECOR_DEFINITIONS[item.kind];
        const renderOrder = definition.layer === 'foreground' ? 5 : definition.layer === 'background' ? 3 : 4;
        object.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            (child as THREE.Mesh).renderOrder = renderOrder;
          }
        });
        visual = { object, phase: item.x + item.z, sways: item.kind === 'plant' || item.kind === 'anubias' || item.kind === 'fern' || item.kind === 'anubias-gold' };
        this.visuals.set(item.id, visual);
        this.group.add(object);
      }
      visual.object.position.set(item.x, 0.13, item.z);
      visual.object.rotation.y = item.rotation;
    }
    this.setSelection(selectedId);
  }

  renderedIds(): string[] {
    return [...this.visuals.keys()];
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
        disposeObject3D(this.ghost, false);
      }
      this.ghostMaterial?.dispose();
      this.ghostKind = kind;
      this.ghost = kind ? createDecorModel(kind, this.assets) : null;
      this.ghostMaterial = kind ? new THREE.MeshBasicMaterial({
        color: '#a9c8a1', transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide,
      }) : null;
      if (this.ghost && this.ghostMaterial) {
        const material = this.ghostMaterial;
        this.ghost.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.material = material;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
          }
        });
        this.group.add(this.ghost);
      }
    }
    if (!this.ghost || !this.ghostMaterial) return;
    this.ghost.visible = true;
    this.ghost.position.set(x, 0.13, z);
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
        const kind = visual.object.userData.decorKind as DecorKind;
        const definition = DECOR_DEFINITIONS[kind];
        const layerFactor = definition.layer === 'background' ? 1.2 : definition.layer === 'midground' ? 1.0 : 0.7;
        const heightFactor = definition.height / 1.0;
        visual.object.rotation.z = Math.sin(elapsedSeconds * 0.7 + visual.phase) * 0.022 * layerFactor * heightFactor;
        visual.object.rotation.x = Math.sin(elapsedSeconds * 0.5 + visual.phase * 1.3) * 0.008 * layerFactor;
      }
    }
  }

  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = enabled;
    if (enabled) {
      for (const visual of this.visuals.values()) {
        visual.object.rotation.z = 0;
        visual.object.rotation.x = 0;
      }
      if (this.ghost) {
        this.ghost.rotation.z = 0;
        this.ghost.rotation.x = 0;
      }
    }
  }

  dispose(): void {
    disposeObject3D(this.group, false);
    this.selectionMaterial.dispose();
    this.ghostMaterial?.dispose();
  }
}
