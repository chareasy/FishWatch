import * as THREE from 'three';
import type { AquariumAssets } from './AquariumAssets';
import type { EffectId } from './AssetCatalog';
import { createSeededRandom } from '../utils/random';

export interface AquariumEffect {
  group: THREE.Group;
  update: (elapsedSeconds: number, deltaSeconds: number) => void;
}

interface ParticleSeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  scale: number;
  phase: number;
}

function particleSeeds(random: () => number, count: number, width: number, height: number, depth: number): ParticleSeed[] {
  return Array.from({ length: count }, () => ({
    x: (random() - 0.5) * width,
    y: random() * height,
    z: (random() - 0.5) * depth,
    speed: 0.35 + random() * 0.8,
    scale: 0.5 + random() * 0.9,
    phase: random() * Math.PI * 2,
  }));
}

function bubbleColumn(): AquariumEffect {
  const group = new THREE.Group();
  const random = createSeededRandom(1201);
  const count = 42;
  const seeds = particleSeeds(random, count, 0.7, 3.1, 0.7);
  const material = new THREE.MeshPhysicalMaterial({
    color: '#d8f3e8', roughness: 0.05, metalness: 0.12,
    transparent: true, opacity: 0.3, depthWrite: false, clearcoat: 1,
  });
  const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), material, count);
  bubbles.frustumCulled = false;
  group.add(bubbles);
  const transform = new THREE.Object3D();
  return {
    group,
    update: (time) => {
      for (let index = 0; index < count; index += 1) {
        const seed = seeds[index];
        const rise = (seed.y + time * seed.speed) % 3.1;
        transform.position.set(
          seed.x + Math.sin(time * 1.4 + seed.phase) * 0.05,
          0.2 + rise,
          seed.z + Math.cos(time * 1.1 + seed.phase) * 0.04,
        );
        transform.scale.setScalar((0.018 + seed.scale * 0.025) * (0.8 + rise / 3.1 * 0.55));
        transform.updateMatrix();
        bubbles.setMatrixAt(index, transform.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    },
  };
}

function feedingShower(): AquariumEffect {
  const group = new THREE.Group();
  const random = createSeededRandom(1202);
  const count = 72;
  const seeds = particleSeeds(random, count, 2.5, 3.2, 1.6);
  const material = new THREE.MeshStandardMaterial({ color: '#b89b62', roughness: 0.86 });
  const pellets = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), material, count);
  pellets.frustumCulled = false;
  group.add(pellets);
  const rippleMaterial = new THREE.MeshBasicMaterial({
    color: '#b9ddd0', transparent: true, opacity: 0.35,
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.45, 48), rippleMaterial);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.y = 0.24;
  group.add(ripple);
  const transform = new THREE.Object3D();
  return {
    group,
    update: (time) => {
      for (let index = 0; index < count; index += 1) {
        const seed = seeds[index];
        const fall = (seed.y + time * seed.speed * 1.35) % 3.2;
        transform.position.set(
          seed.x + Math.sin(time * 0.7 + seed.phase) * 0.08,
          3.35 - fall,
          seed.z,
        );
        transform.rotation.set(time + seed.phase, seed.phase, time * 0.7);
        transform.scale.set(0.018 * seed.scale, 0.012 * seed.scale, 0.018 * seed.scale);
        transform.updateMatrix();
        pellets.setMatrixAt(index, transform.matrix);
      }
      pellets.instanceMatrix.needsUpdate = true;
      const pulse = (time * 0.55) % 1;
      ripple.scale.setScalar(0.6 + pulse * 3.8);
      rippleMaterial.opacity = (1 - pulse) * 0.28;
    },
  };
}

function causticLight(assets: AquariumAssets): AquariumEffect {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    map: assets.causticMap,
    color: '#e4f3c9',
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.8), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.22;
  group.add(plane);
  const rayMaterial = new THREE.MeshBasicMaterial({
    color: '#cfe7bd', transparent: true, opacity: 0.035,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  for (let index = 0; index < 4; index += 1) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.5 + index * 0.08, 3.8, 16, 1, true), rayMaterial);
    ray.position.set(-1.6 + index * 1.05, 1.9, -0.4 + index * 0.18);
    ray.rotation.z = -0.18 + index * 0.05;
    group.add(ray);
  }
  return {
    group,
    update: (time) => {
      assets.causticMap.offset.set(time * 0.018, time * 0.012);
      material.opacity = 0.34 + (Math.sin(time * 0.7) + 1) * 0.06;
    },
  };
}

function growthSparkles(): AquariumEffect {
  const group = new THREE.Group();
  const random = createSeededRandom(1204);
  const count = 96;
  const seeds = particleSeeds(random, count, 2.2, 2.4, 1.6);
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#e7cf83', size: 0.045, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  group.add(points);
  return {
    group,
    update: (time) => {
      for (let index = 0; index < count; index += 1) {
        const seed = seeds[index];
        const rise = (seed.y + time * seed.speed * 0.55) % 2.4;
        positions[index * 3] = seed.x + Math.sin(time * 0.8 + seed.phase) * 0.18;
        positions[index * 3 + 1] = 0.25 + rise;
        positions[index * 3 + 2] = seed.z + Math.cos(time * 0.7 + seed.phase) * 0.14;
      }
      geometry.attributes.position.needsUpdate = true;
      material.opacity = 0.62 + (Math.sin(time * 2.2) + 1) * 0.14;
    },
  };
}

function filterCurrent(): AquariumEffect {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.2, 2.7, -0.4),
    new THREE.Vector3(-1.1, 2.2, -0.1),
    new THREE.Vector3(0.2, 1.5, 0.2),
    new THREE.Vector3(1.8, 0.7, 0.1),
  ]);
  const material = new THREE.MeshBasicMaterial({
    color: '#8dc8bd', transparent: true, opacity: 0.09,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.22, 10, false), material));
  const random = createSeededRandom(1205);
  const count = 46;
  const phases = Array.from({ length: count }, () => random());
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const pointMaterial = new THREE.PointsMaterial({
    color: '#c9eee2', size: 0.035, transparent: true, opacity: 0.72,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  group.add(new THREE.Points(geometry, pointMaterial));
  const point = new THREE.Vector3();
  return {
    group,
    update: (time) => {
      for (let index = 0; index < count; index += 1) {
        curve.getPointAt((phases[index] + time * 0.09) % 1, point);
        positions[index * 3] = point.x;
        positions[index * 3 + 1] = point.y + Math.sin(time + index) * 0.04;
        positions[index * 3 + 2] = point.z;
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}

function nightPlankton(): AquariumEffect {
  const group = new THREE.Group();
  const random = createSeededRandom(1206);
  const count = 150;
  const seeds = particleSeeds(random, count, 5, 3.2, 3.2);
  const positions = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#9ed8c5', size: 0.025, transparent: true, opacity: 0.55,
    blending: THREE.AdditiveBlending, depthWrite: false,
  });
  group.add(new THREE.Points(geometry, material));
  return {
    group,
    update: (time) => {
      for (let index = 0; index < count; index += 1) {
        const seed = seeds[index];
        positions[index * 3] = seed.x + Math.sin(time * 0.18 + seed.phase) * 0.22;
        positions[index * 3 + 1] = 0.2 + (seed.y + time * 0.025 * seed.speed) % 3.2;
        positions[index * 3 + 2] = seed.z + Math.cos(time * 0.15 + seed.phase) * 0.18;
      }
      geometry.attributes.position.needsUpdate = true;
      material.opacity = 0.42 + (Math.sin(time * 0.9) + 1) * 0.12;
    },
  };
}

export function createAquariumEffect(id: EffectId, assets: AquariumAssets): AquariumEffect {
  if (id === 'bubble-column') return bubbleColumn();
  if (id === 'feeding-shower') return feedingShower();
  if (id === 'caustic-light') return causticLight(assets);
  if (id === 'growth-sparkles') return growthSparkles();
  if (id === 'filter-current') return filterCurrent();
  return nightPlankton();
}
