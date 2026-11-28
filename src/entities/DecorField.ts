import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AquariumAssets } from '../assets/AquariumAssets';
import { DECOR_DEFINITIONS } from '../game/config';
import type { DecorKind } from '../game/config';
import type { DecorPlacementState } from '../game/types';
import { createSeededRandom } from '../utils/random';
import { disposeObject3D } from '../utils/dispose';

interface DecorVisual {
  object: THREE.Group;
  phase: number;
  sways: boolean;
}

function rockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 2).toNonIndexed();
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const y = positions.getY(index);
    const z = positions.getZ(index);
    const distortion = 0.9 + Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 0.09;
    positions.setXYZ(index, x * distortion, y * distortion, z * distortion);
  }
  geometry.computeVertexNormals();
  const colors = new Float32Array(positions.count * 3);
  const color = new THREE.Color();
  for (let index = 0; index < positions.count; index += 1) {
    const variation = Math.sin(
      positions.getX(index) * 9.7 + positions.getY(index) * 15.3 + positions.getZ(index) * 21.1,
    ) * 0.12;
    const shade = 0.82 + variation + positions.getY(index) * 0.08;
    color.setRGB(shade, shade * 1.02, shade * 0.93);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function driftwoodGeometry(): THREE.BufferGeometry {
  const branches: THREE.BufferGeometry[] = [];
  const paths = [
    [[-0.58, 0.13, 0], [-0.25, 0.25, 0.03], [0.12, 0.28, -0.02], [0.52, 0.48, 0.02]],
    [[-0.16, 0.24, 0.02], [-0.06, 0.52, -0.04], [0.12, 0.81, -0.08]],
    [[0.14, 0.29, -0.01], [0.32, 0.56, 0.04], [0.5, 0.72, 0.09]],
    [[-0.37, 0.19, 0.02], [-0.48, 0.42, 0.08], [-0.62, 0.54, 0.12]],
    [[0.35, 0.38, 0.03], [0.5, 0.3, 0.18], [0.64, 0.34, 0.23]],
    [[-0.48, 0.15, 0], [-0.58, 0.1, 0.18], [-0.72, 0.09, 0.26]],
  ];
  for (let index = 0; index < paths.length; index += 1) {
    const points = paths[index].map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(points);
    const radius = index === 0 ? 0.085 : 0.035 + index * 0.004;
    const tube = new THREE.TubeGeometry(curve, 12, radius, 7, false);
    const positions = tube.attributes.position;
    for (let ring = 0; ring <= 12; ring += 1) {
      const t = ring / 12;
      const center = curve.getPointAt(t);
      const taper = 1 - t * 0.62;
      for (let side = 0; side <= 7; side += 1) {
        const vertex = ring * 8 + side;
        positions.setXYZ(
          vertex,
          center.x + (positions.getX(vertex) - center.x) * taper,
          center.y + (positions.getY(vertex) - center.y) * taper,
          center.z + (positions.getZ(vertex) - center.z) * taper,
        );
      }
    }
    tube.computeVertexNormals();
    branches.push(tube);
    for (const [t, scale] of [[0, 1], [1, 0.38]] as const) {
      const cap = new THREE.SphereGeometry(radius * scale, 8, 6);
      cap.translate(curve.getPointAt(t).x, curve.getPointAt(t).y, curve.getPointAt(t).z);
      branches.push(cap);
    }
  }
  const merged = mergeGeometries(branches);
  for (const branch of branches) branch.dispose();
  if (!merged) throw new Error('Unable to merge driftwood geometry');
  return merged;
}

function leafGeometry(): THREE.BufferGeometry {
  const segments = 9;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const width = Math.sin(t * Math.PI) * 0.085 + 0.003;
    const bend = t * t * 0.16;
    positions.push(-width, t, bend, width, t, bend);
    uvs.push(0, t, 1, t);
    if (index < segments) {
      const offset = index * 2;
      indices.push(offset, offset + 1, offset + 2, offset + 1, offset + 3, offset + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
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
        const object = this.createDecor(item.kind, Math.floor((item.x + 8) * 1009 + (item.z + 8) * 9176));
        object.userData.decorId = item.id;
        object.traverse((child) => { child.userData.decorId = item.id; });
        visual = { object, phase: item.x + item.z, sways: item.kind === 'plant' || item.kind === 'anubias' };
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
      this.ghost = kind ? this.createDecor(kind) : null;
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
        visual.object.rotation.z = Math.sin(elapsedSeconds * 0.7 + visual.phase) * 0.022;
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
    disposeObject3D(this.group, false);
    this.selectionMaterial.dispose();
    this.ghostMaterial?.dispose();
  }

  private createDecor(kind: DecorKind, seed = 527): THREE.Group {
    const group = new THREE.Group();
    group.userData.decorKind = kind;
    const definition = DECOR_DEFINITIONS[kind];
    if (kind === 'rock') {
      const geometry = rockGeometry();
      const rock = new THREE.Mesh(geometry, this.assets.rock);
      rock.position.y = definition.height * 0.43;
      rock.scale.set(definition.width * 0.54, definition.height * 0.56, definition.depth * 0.58);
      rock.rotation.set(0.12, 0.35, 0.08);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
      const pebble = new THREE.Mesh(geometry, this.assets.rock);
      pebble.scale.set(definition.width * 0.25, definition.height * 0.22, definition.depth * 0.27);
      pebble.position.set(definition.width * 0.28, definition.height * 0.12, definition.depth * 0.16);
      pebble.rotation.y = 1.4;
      pebble.castShadow = true;
      group.add(pebble);
    } else if (kind === 'driftwood') {
      const wood = new THREE.Mesh(driftwoodGeometry(), this.assets.driftwood);
      wood.scale.set(definition.width / 1.35, definition.height / 0.9, definition.depth / 0.55);
      wood.castShadow = true;
      wood.receiveShadow = true;
      group.add(wood);
    } else if (kind === 'stone-cave') {
      const interior = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), this.assets.cabinet);
      interior.scale.set(0.72, 0.56, 0.62);
      interior.position.y = 0.27;
      group.add(interior);
      const geometry = rockGeometry();
      const stones: Array<[number, number, number, number, number, number]> = [
        [-0.34, 0.25, 0, 0.34, 0.46, 0.4],
        [0.34, 0.25, 0, 0.34, 0.46, 0.4],
        [0, 0.55, -0.02, 0.52, 0.28, 0.42],
      ];
      for (const [x, y, z, sx, sy, sz] of stones) {
        const stone = new THREE.Mesh(geometry, this.assets.rock);
        stone.position.set(x, y, z);
        stone.scale.set(sx, sy, sz);
        stone.rotation.set(0.08, x * 2, x * 0.2);
        stone.castShadow = true;
        stone.receiveShadow = true;
        group.add(stone);
      }
    } else {
      this.createPlant(group, definition.height, seed);
    }
    return group;
  }

  private createPlant(group: THREE.Group, height: number, seed: number): void {
    const random = createSeededRandom(seed);
    const stems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.009, 0.015, 1, 5),
      this.assets.plantStem,
      6,
    );
    const leaves = new THREE.InstancedMesh(leafGeometry(), this.assets.plantLeaf, 24);
    const transform = new THREE.Object3D();
    for (let index = 0; index < stems.count; index += 1) {
      const angle = index / stems.count * Math.PI * 2;
      const stemHeight = height * (0.68 + random() * 0.38);
      transform.position.set(Math.cos(angle) * 0.07, stemHeight / 2, Math.sin(angle) * 0.07);
      transform.rotation.set(Math.sin(angle) * 0.09, angle, Math.cos(angle) * 0.1);
      transform.scale.set(1, stemHeight, 1);
      transform.updateMatrix();
      stems.setMatrixAt(index, transform.matrix);
    }
    for (let index = 0; index < leaves.count; index += 1) {
      const angle = index * 2.39996;
      const level = 0.24 + (index % 6) / 6 * 0.7;
      transform.position.set(Math.cos(angle) * 0.055, height * level, Math.sin(angle) * 0.055);
      transform.rotation.set(0.25 + random() * 0.4, angle, 0.55 + random() * 0.65);
      const scale = 0.48 + random() * 0.36;
      transform.scale.set(scale * (group.userData.decorKind === 'anubias' ? 1.8 : 1), height * (0.32 + random() * 0.15), scale);
      transform.updateMatrix();
      leaves.setMatrixAt(index, transform.matrix);
    }
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    group.add(stems, leaves);
  }
}
