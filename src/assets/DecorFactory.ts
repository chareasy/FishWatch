import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AquariumAssets } from './AquariumAssets';
import { DECOR_DEFINITIONS } from '../game/config';
import type { DecorKind } from '../game/config';
import { createSeededRandom } from '../utils/random';

export type DecorAssetId = DecorKind | 'moss-rock' | 'branch-arch' | 'fern' | 'anubias-gold' | 'river-stone' | 'red-rock' | 'hairgrass';

function rockGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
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
  const segments = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const ripple = 1 + Math.sin(t * 18) * 0.05;
    const width = (Math.sin(t * Math.PI) * 0.09 + 0.004) * ripple;
    const bend = t * t * 0.16;
    const crease = 0.014 * (1 - t * 0.4);
    // Three vertices per row give the leaf a raised midrib and folded edges.
    positions.push(-width, t, bend + crease * 0.35);
    positions.push(0, t, bend - crease);
    positions.push(width, t, bend + crease * 0.35);
    uvs.push(0, t, 0.5, t, 1, t);
    const shade = 0.74 + t * 0.42;
    colors.push(shade * 0.9, shade, shade * 0.86);
    colors.push(shade * 0.97, shade * 1.04, shade * 0.92);
    colors.push(shade * 0.9, shade, shade * 0.86);
  }
  for (let index = 0; index < segments; index += 1) {
    const a = index * 3;
    indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    indices.push(a + 1, a + 2, a + 4, a + 2, a + 5, a + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function grassBladeGeometry(): THREE.BufferGeometry {
  const segments = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments;
    const width = 0.026 * (1 - t) + 0.002;
    const lean = t * t * 0.22;
    positions.push(-width, t, lean);
    positions.push(width, t, lean);
    uvs.push(0, t, 1, t);
    const shade = 0.68 + t * 0.5;
    colors.push(shade * 0.88, shade, shade * 0.8);
    colors.push(shade * 0.88, shade, shade * 0.8);
  }
  for (let index = 0; index < segments; index += 1) {
    const a = index * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createPlant(group: THREE.Group, assets: AquariumAssets, height: number, seed: number, gold = false): void {
  const random = createSeededRandom(seed);
  const stems = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.009, 0.015, 1, 5),
    assets.plantStem,
    6,
  );
  const leaves = new THREE.InstancedMesh(
    leafGeometry(),
    gold ? assets.plantLeafGold : assets.plantLeaf,
    24,
  );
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
    transform.scale.set(scale * (gold ? 1.8 : 1), height * (0.32 + random() * 0.15), scale);
    transform.updateMatrix();
    leaves.setMatrixAt(index, transform.matrix);
  }
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  group.add(stems, leaves);
}

export function createDecorModel(kind: DecorKind, assets: AquariumAssets, seed = 527): THREE.Group {
  const group = new THREE.Group();
  group.userData.decorKind = kind;
  const definition = DECOR_DEFINITIONS[kind];
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(definition.width * 1.25, definition.depth * 1.35),
    assets.contactShadow,
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.012;
  contact.renderOrder = 1;
  group.add(contact);

  if (kind === 'rock') {
    const geometry = rockGeometry();
    const rock = new THREE.Mesh(geometry, assets.rock);
    rock.position.y = definition.height * 0.43;
    rock.scale.set(definition.width * 0.54, definition.height * 0.56, definition.depth * 0.58);
    rock.rotation.set(0.12, 0.35, 0.08);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
    const pebble = new THREE.Mesh(geometry, assets.rock);
    pebble.scale.set(definition.width * 0.25, definition.height * 0.22, definition.depth * 0.27);
    pebble.position.set(definition.width * 0.28, definition.height * 0.12, definition.depth * 0.16);
    pebble.rotation.y = 1.4;
    pebble.castShadow = true;
    group.add(pebble);
  } else if (kind === 'driftwood') {
    const wood = new THREE.Mesh(driftwoodGeometry(), assets.driftwood);
    wood.scale.set(definition.width / 1.35, definition.height / 0.9, definition.depth / 0.55);
    wood.castShadow = true;
    wood.receiveShadow = true;
    group.add(wood);
  } else if (kind === 'stone-cave') {
    const interior = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), assets.cabinet);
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
      const stone = new THREE.Mesh(geometry, assets.rock);
      stone.position.set(x, y, z);
      stone.scale.set(sx, sy, sz);
      stone.rotation.set(0.08, x * 2, x * 0.2);
      stone.castShadow = true;
      stone.receiveShadow = true;
      group.add(stone);
    }
  } else if (kind === 'moss-rock') {
    const rock = new THREE.Mesh(rockGeometry(), assets.mossStone);
    rock.scale.set(0.72, 0.42, 0.56);
    rock.position.y = 0.32;
    rock.rotation.set(0.08, 0.4, -0.05);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
    const moss = new THREE.Mesh(rockGeometry(), assets.mossStone);
    moss.scale.set(0.38, 0.1, 0.3);
    moss.position.set(-0.12, 0.62, 0.02);
    group.add(moss);
  } else if (kind === 'branch-arch') {
    const geometry = driftwoodGeometry();
    for (const side of [-1, 1]) {
      const branch = new THREE.Mesh(geometry, assets.driftwood);
      branch.scale.set(0.82, 0.9, 0.82);
      branch.rotation.z = side * 0.68;
      branch.position.set(side * 0.38, 0.12, 0);
      branch.castShadow = true;
      group.add(branch);
    }
  } else if (kind === 'river-stone') {
    const stone = new THREE.Mesh(rockGeometry(), assets.rock);
    stone.scale.set(0.78, 0.24, 0.52);
    stone.position.y = 0.2;
    stone.rotation.y = seed * 0.001;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  } else if (kind === 'red-rock') {
    const stone = new THREE.Mesh(rockGeometry(), assets.redRock);
    stone.scale.set(0.68, 0.46, 0.5);
    stone.position.y = 0.24;
    stone.rotation.set(0.08, seed * 0.002, -0.04);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
    const chip = new THREE.Mesh(rockGeometry(), assets.redRock);
    chip.scale.set(0.24, 0.14, 0.2);
    chip.position.set(0.28, 0.1, 0.12);
    chip.castShadow = true;
    group.add(chip);
  } else if (kind === 'hairgrass') {
    const random = createSeededRandom(seed);
    for (let index = 0; index < 11; index += 1) {
      const blade = new THREE.Mesh(grassBladeGeometry(), assets.plantLeaf);
      const height = definition.height * (0.55 + random() * 0.5);
      blade.scale.set(1, height, 1);
      blade.position.set((random() - 0.5) * 0.34, 0.1, (random() - 0.5) * 0.24);
      blade.rotation.y = random() * Math.PI * 2;
      blade.rotation.z = (random() - 0.5) * 0.5;
      blade.castShadow = true;
      group.add(blade);
    }
  } else {
    createPlant(group, assets, definition.height, seed, kind === 'anubias-gold');
  }
  return group;
}

export function createDecorAsset(id: DecorAssetId, assets: AquariumAssets, seed = 527): THREE.Group {
  if (id === 'moss-rock') {
    const group = new THREE.Group();
    const rock = new THREE.Mesh(rockGeometry(), assets.mossStone);
    rock.scale.set(0.72, 0.42, 0.56);
    rock.position.y = 0.32;
    rock.rotation.set(0.08, 0.4, -0.05);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
    const moss = new THREE.Mesh(rockGeometry(), assets.mossStone);
    moss.scale.set(0.38, 0.1, 0.3);
    moss.position.set(-0.12, 0.62, 0.02);
    group.add(moss);
    return group;
  }
  if (id === 'branch-arch') {
    const group = new THREE.Group();
    const geometry = driftwoodGeometry();
    for (const side of [-1, 1]) {
      const branch = new THREE.Mesh(geometry, assets.driftwood);
      branch.scale.set(0.82, 0.9, 0.82);
      branch.rotation.z = side * 0.68;
      branch.position.set(side * 0.38, 0.12, 0);
      branch.castShadow = true;
      group.add(branch);
    }
    return group;
  }
  if (id === 'fern') {
    const group = new THREE.Group();
    createPlant(group, assets, 1.15, seed);
    group.scale.set(1.45, 1, 1.45);
    return group;
  }
  if (id === 'anubias-gold') {
    const group = new THREE.Group();
    createPlant(group, assets, 0.72, seed, true);
    return group;
  }
  if (id === 'river-stone') {
    const group = new THREE.Group();
    const stone = new THREE.Mesh(rockGeometry(), assets.rock);
    stone.scale.set(0.78, 0.24, 0.52);
    stone.position.y = 0.2;
    stone.rotation.y = seed * 0.001;
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
    return group;
  }
  return createDecorModel(id, assets, seed);
}
