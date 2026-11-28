import * as THREE from 'three';
import { FISH_SPECIES } from '../game/config';
import type { FishSpeciesId } from '../game/config';
import { createSeededRandom } from '../utils/random';

function canvasTexture(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D, width: number, height: number) => void,
  color = true,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  draw(context, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function noiseTexture(seed: number, size = 256): THREE.CanvasTexture {
  const random = createSeededRandom(seed);
  return canvasTexture(size, size, (context, width, height) => {
    const image = context.createImageData(width, height);
    for (let index = 0; index < image.data.length; index += 4) {
      const value = 90 + random() * 100;
      image.data[index] = value;
      image.data[index + 1] = value;
      image.data[index + 2] = value;
      image.data[index + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }, false);
}

function sandTexture(): THREE.CanvasTexture {
  const random = createSeededRandom(71);
  return canvasTexture(512, 512, (context, width, height) => {
    context.fillStyle = '#b7a47d';
    context.fillRect(0, 0, width, height);
    for (let index = 0; index < 18000; index += 1) {
      const light = random() > 0.52;
      context.fillStyle = light
        ? `rgba(235,220,181,${0.15 + random() * 0.35})`
        : `rgba(83,69,45,${0.08 + random() * 0.28})`;
      const radius = 0.3 + random() * 1.4;
      context.beginPath();
      context.arc(random() * width, random() * height, radius, 0, Math.PI * 2);
      context.fill();
    }
  });
}

function rockTexture(): THREE.CanvasTexture {
  const random = createSeededRandom(93);
  return canvasTexture(512, 512, (context, width, height) => {
    context.fillStyle = '#77796c';
    context.fillRect(0, 0, width, height);
    for (let index = 0; index < 1400; index += 1) {
      const value = 55 + Math.floor(random() * 100);
      context.fillStyle = `rgba(${value},${value + 3},${value - 4},${0.08 + random() * 0.22})`;
      context.beginPath();
      context.ellipse(
        random() * width,
        random() * height,
        1 + random() * 12,
        1 + random() * 7,
        random() * Math.PI,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    for (let index = 0; index < 30; index += 1) {
      context.strokeStyle = `rgba(42,45,39,${0.08 + random() * 0.14})`;
      context.lineWidth = 0.5 + random() * 2;
      context.beginPath();
      const x = random() * width;
      const y = random() * height;
      context.moveTo(x, y);
      context.bezierCurveTo(x + 20, y - 12, x + 45, y + 18, x + 80, y + 4);
      context.stroke();
    }
  });
}

function woodTexture(): THREE.CanvasTexture {
  const random = createSeededRandom(131);
  return canvasTexture(512, 256, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#6f5136');
    gradient.addColorStop(0.5, '#493321');
    gradient.addColorStop(1, '#76563a');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    for (let index = 0; index < 170; index += 1) {
      const y = random() * height;
      context.strokeStyle = `rgba(${random() > 0.5 ? '28,17,10' : '181,137,84'},${0.08 + random() * 0.22})`;
      context.lineWidth = 0.4 + random() * 2.2;
      context.beginPath();
      context.moveTo(-10, y);
      context.bezierCurveTo(width * 0.3, y + random() * 18 - 9, width * 0.7, y + random() * 22 - 11, width + 10, y + random() * 12 - 6);
      context.stroke();
    }
    for (let index = 0; index < 7; index += 1) {
      const x = random() * width;
      const y = random() * height;
      for (let ring = 1; ring < 8; ring += 1) {
        context.strokeStyle = `rgba(31,20,12,${0.22 - ring * 0.018})`;
        context.lineWidth = 1;
        context.beginPath();
        context.ellipse(x, y, ring * 4, ring * 1.8, 0.08, 0, Math.PI * 2);
        context.stroke();
      }
    }
  });
}

function scaleTexture(speciesId: FishSpeciesId): THREE.CanvasTexture {
  const species = FISH_SPECIES[speciesId];
  const random = createSeededRandom(200 + Object.keys(FISH_SPECIES).indexOf(speciesId));
  return canvasTexture(512, 256, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#263b3a');
    gradient.addColorStop(0.28, species.bodyColor);
    gradient.addColorStop(0.68, species.bodyColor);
    gradient.addColorStop(1, '#d3d5bd');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);

    if (speciesId === 'zebra-danio') {
      for (let x = -20; x < width + 30; x += 48) {
        context.fillStyle = 'rgba(28,53,65,0.72)';
        context.beginPath();
        context.moveTo(x, 0);
        for (let y = 0; y <= height; y += 8) {
          context.lineTo(x + Math.sin(y * 0.08) * 5, y);
        }
        for (let y = height; y >= 0; y -= 8) {
          context.lineTo(x + 17 + Math.sin(y * 0.08) * 5, y);
        }
        context.closePath();
        context.fill();
      }
    } else {
      context.lineWidth = 0.8;
      for (let row = 0; row < 18; row += 1) {
        for (let x = -12; x < width + 12; x += 18) {
          const offset = row % 2 ? 9 : 0;
          context.strokeStyle = `rgba(240,244,218,${0.1 + random() * 0.12})`;
          context.beginPath();
          context.arc(x + offset, row * 15, 10, 0.15, Math.PI - 0.15);
          context.stroke();
          context.strokeStyle = 'rgba(24,46,42,0.1)';
          context.beginPath();
          context.arc(x + offset, row * 15 + 2, 10, Math.PI + 0.15, Math.PI * 2 - 0.15);
          context.stroke();
        }
      }
    }

    if (speciesId === 'neon-tetra' || speciesId === 'rummy-nose-tetra') {
      context.fillStyle = speciesId === 'neon-tetra' ? 'rgba(77,221,216,0.82)' : 'rgba(116,183,181,0.52)';
      context.fillRect(0, height * 0.39, width, height * 0.13);
      context.fillStyle = 'rgba(194,73,54,0.76)';
      context.fillRect(0, height * 0.64, width, height * 0.17);
      if (speciesId === 'rummy-nose-tetra') {
        context.fillStyle = 'rgba(184,62,48,0.9)';
        context.fillRect(width * 0.86, height * 0.32, width * 0.14, height * 0.34);
        context.fillRect(0, height * 0.42, width * 0.16, height * 0.16);
      }
    } else if (speciesId === 'guppy') {
      for (let index = 0; index < 90; index += 1) {
        context.fillStyle = `rgba(245,190,91,${0.18 + random() * 0.35})`;
        context.beginPath();
        context.arc(random() * width, height * (0.25 + random() * 0.5), 1 + random() * 2.8, 0, Math.PI * 2);
        context.fill();
      }
    } else if (speciesId === 'blue-eye-rasbora') {
      context.fillStyle = 'rgba(207,182,104,0.42)';
      context.fillRect(0, height * 0.46, width, height * 0.08);
    } else if (speciesId === 'cherry-barb') {
      context.fillStyle = 'rgba(202,74,61,0.62)';
      context.fillRect(0, height * 0.56, width, height * 0.13);
      for (let x = 20; x < width; x += 72) {
        context.fillStyle = 'rgba(226,102,78,0.5)';
        context.beginPath();
        context.arc(x, height * 0.34, 7, 0, Math.PI * 2);
        context.fill();
      }
    } else if (speciesId === 'honey-gourami') {
      for (let x = 0; x < width; x += 64) {
        context.fillStyle = 'rgba(232,190,105,0.24)';
        context.fillRect(x, 0, 12, height);
      }
      context.fillStyle = 'rgba(126,82,56,0.32)';
      context.fillRect(0, height * 0.7, width, height * 0.08);
    } else if (speciesId === 'peppered-corydoras') {
      for (let index = 0; index < 150; index += 1) {
        context.fillStyle = `rgba(38,43,36,${0.2 + random() * 0.38})`;
        context.beginPath();
        context.arc(random() * width, random() * height, 0.8 + random() * 1.7, 0, Math.PI * 2);
        context.fill();
      }
    }
  });
}

function scaleBumpTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 128, (context, width, height) => {
    context.fillStyle = '#7a7a7a';
    context.fillRect(0, 0, width, height);
    context.lineWidth = 1.2;
    const radius = 8;
    for (let row = -1; row < 10; row += 1) {
      for (let x = -12; x < width + 12; x += 16) {
        const offset = row % 2 ? 8 : 0;
        const centerY = row * 14;
        context.strokeStyle = '#b8b8b8';
        context.beginPath();
        context.arc(x + offset, centerY, radius, 0.08, Math.PI - 0.08);
        context.stroke();
        context.strokeStyle = '#454545';
        context.beginPath();
        context.arc(x + offset, centerY + 1.5, radius, Math.PI + 0.08, Math.PI * 2 - 0.08);
        context.stroke();
      }
    }
  }, false);
}

function finRayTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (context, width, height) => {
    const gradient = context.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, 'rgba(255,255,255,0.55)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(1, 'rgba(255,255,255,0.72)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, width, height);
    context.lineWidth = 1.4;
    for (let index = 0; index <= 12; index += 1) {
      const y = index / 12 * height;
      context.strokeStyle = index % 2 === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(140,160,145,0.5)';
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(width * 0.35, y + 1.5, width * 0.7, y - 1.5, width, y);
      context.stroke();
    }
    context.strokeStyle = 'rgba(255,255,255,0.8)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(0, height / 2, height * 0.48, -Math.PI / 2, Math.PI / 2);
    context.stroke();
  }, false);
}

function causticTexture(): THREE.CanvasTexture {
  const random = createSeededRandom(307);
  return canvasTexture(512, 512, (context, width, height) => {
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.lineCap = 'round';
    for (let index = 0; index < 46; index += 1) {
      const x = random() * width;
      const y = random() * height;
      const radius = 14 + random() * 42;
      context.strokeStyle = `rgba(210,246,224,${0.25 + random() * 0.55})`;
      context.lineWidth = 1 + random() * 2.2;
      context.beginPath();
      context.ellipse(x, y, radius, radius * (0.3 + random() * 0.35), random() * Math.PI, 0.2, Math.PI * 1.7);
      context.stroke();
    }
  });
}

function waterNormalTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = Math.sin(x * 0.19 + y * 0.07) * 0.35 + Math.cos(y * 0.23) * 0.15;
      const dy = Math.cos(y * 0.17 + x * 0.05) * 0.35 + Math.sin(x * 0.21) * 0.15;
      const offset = (y * size + x) * 4;
      data[offset] = 128 + dx * 127;
      data[offset + 1] = 128 + dy * 127;
      data[offset + 2] = 245;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export class AquariumAssets {
  private readonly textures = new Set<THREE.Texture>();
  private readonly materials = new Set<THREE.Material>();
  readonly sandMap = this.track(sandTexture());
  readonly sandBump = this.track(noiseTexture(72));
  readonly rockMap = this.track(rockTexture());
  readonly rockBump = this.track(noiseTexture(94));
  readonly woodMap = this.track(woodTexture());
  readonly woodBump = this.track(noiseTexture(132));
  readonly causticMap = this.track(causticTexture());
  readonly waterNormal = this.track(waterNormalTexture());
  readonly substrate = this.material(new THREE.MeshStandardMaterial({
    map: this.sandMap,
    bumpMap: this.sandBump,
    bumpScale: 0.028,
    roughness: 0.96,
    color: '#e0cfaa',
  }));
  readonly rock = this.material(new THREE.MeshStandardMaterial({
    map: this.rockMap,
    bumpMap: this.rockBump,
    bumpScale: 0.055,
    roughness: 0.92,
    vertexColors: true,
  }));
  readonly mossStone = this.material(new THREE.MeshStandardMaterial({
    map: this.rockMap,
    bumpMap: this.rockBump,
    bumpScale: 0.075,
    color: '#667353',
    roughness: 0.98,
    vertexColors: true,
  }));
  readonly basalt = this.material(new THREE.MeshStandardMaterial({
    color: '#353d3b',
    bumpMap: this.rockBump,
    bumpScale: 0.085,
    roughness: 0.84,
  }));
  readonly redRock = this.material(new THREE.MeshStandardMaterial({
    map: this.rockMap,
    bumpMap: this.rockBump,
    bumpScale: 0.06,
    color: '#a36c5a',
    roughness: 0.92,
    vertexColors: true,
  }));
  readonly ceramic = this.material(new THREE.MeshPhysicalMaterial({
    color: '#d8d1b8',
    roughness: 0.24,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
  }));
  readonly shell = this.material(new THREE.MeshPhysicalMaterial({
    color: '#d9c9a6',
    roughness: 0.32,
    clearcoat: 0.55,
    clearcoatRoughness: 0.16,
    iridescence: 0.18,
    iridescenceIOR: 1.3,
  }));
  readonly brushedMetal = this.material(new THREE.MeshStandardMaterial({
    color: '#9da8a2',
    metalness: 0.92,
    roughness: 0.31,
  }));
  readonly resin = this.material(new THREE.MeshPhysicalMaterial({
    color: '#5b3b24',
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  }));
  readonly driftwood = this.material(new THREE.MeshStandardMaterial({
    map: this.woodMap,
    bumpMap: this.woodBump,
    bumpScale: 0.045,
    roughness: 0.86,
  }));
  readonly plantLeaf = this.material(new THREE.MeshPhysicalMaterial({
    color: '#6e9954',
    roughness: 0.48,
    sheen: 0.45,
    sheenColor: new THREE.Color('#b5cf7b'),
    sheenRoughness: 0.7,
    side: THREE.DoubleSide,
  }));
  readonly plantLeafGold = this.material(new THREE.MeshPhysicalMaterial({
    color: '#9b9b58',
    roughness: 0.46,
    sheen: 0.5,
    sheenColor: new THREE.Color('#d8cb83'),
    sheenRoughness: 0.65,
    side: THREE.DoubleSide,
  }));
  readonly plantStem = this.material(new THREE.MeshStandardMaterial({
    color: '#496b3c',
    roughness: 0.72,
  }));
  readonly cabinet = this.material(new THREE.MeshStandardMaterial({
    map: this.woodMap,
    color: '#33291f',
    roughness: 0.72,
  }));
  readonly frame = this.material(new THREE.MeshStandardMaterial({
    color: '#202927',
    roughness: 0.3,
    metalness: 0.72,
  }));
  readonly silicone = this.material(new THREE.MeshStandardMaterial({
    color: '#101817',
    roughness: 0.88,
  }));
  readonly glass = this.material(new THREE.MeshPhysicalMaterial({
    color: '#b8dcd4',
    roughness: 0.06,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    side: THREE.DoubleSide,
  }));
  readonly water = this.material(new THREE.MeshPhysicalMaterial({
    color: '#3e746d',
    roughness: 0.14,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    side: THREE.BackSide,
  }));
  readonly waterSurface = this.material(new THREE.MeshPhysicalMaterial({
    color: '#9bc9bd',
    normalMap: this.waterNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughness: 0.12,
    metalness: 0.08,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    side: THREE.DoubleSide,
  }));
  readonly eye = this.material(new THREE.MeshPhysicalMaterial({
    color: '#101917',
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  }));
  readonly eyeGlint = this.material(new THREE.MeshBasicMaterial({ color: '#e7f3df' }));
  readonly iris = this.material(new THREE.MeshStandardMaterial({
    color: '#b6a15b', roughness: 0.28, metalness: 0.18,
  }));
  readonly fishLine = this.material(new THREE.MeshStandardMaterial({
    color: '#2a3a36', roughness: 0.5, metalness: 0.05,
  }));
  private readonly fishScaleBump = this.track(scaleBumpTexture());
  private readonly fishFinRays = this.track(finRayTexture());
  readonly fishBody = new Map<FishSpeciesId, THREE.MeshPhysicalMaterial>();
  readonly fishFin = new Map<FishSpeciesId, THREE.MeshPhysicalMaterial>();

  constructor() {
    this.sandMap.repeat.set(3, 2);
    this.sandBump.repeat.set(8, 6);
    this.rockMap.repeat.set(1.5, 1.5);
    this.rockBump.repeat.set(2, 2);
    this.woodMap.repeat.set(2, 1);
    this.woodBump.repeat.set(3, 2);
    this.causticMap.repeat.set(2, 1.5);
    this.waterNormal.repeat.set(3, 2);

    for (const speciesId of Object.keys(FISH_SPECIES) as FishSpeciesId[]) {
      const species = FISH_SPECIES[speciesId];
      this.fishBody.set(speciesId, this.material(new THREE.MeshPhysicalMaterial({
        map: this.track(scaleTexture(speciesId)),
        bumpMap: this.fishScaleBump,
        bumpScale: 0.008,
        roughness: 0.46,
        metalness: 0.02,
        clearcoat: 0.28,
        clearcoatRoughness: 0.3,
        iridescence: speciesId === 'neon-tetra' || speciesId === 'rummy-nose-tetra' ? 0.3 : 0.08,
        iridescenceIOR: 1.3,
        iridescenceThicknessRange: [120, 380],
      })));
      this.fishFin.set(speciesId, this.material(new THREE.MeshPhysicalMaterial({
        color: species.finColor,
        map: this.fishFinRays,
        roughness: 0.5,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        clearcoat: 0.2,
        side: THREE.DoubleSide,
      })));
    }
  }

  dispose(): void {
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
  }

  private track<T extends THREE.Texture>(texture: T): T {
    this.textures.add(texture);
    return texture;
  }

  private material<T extends THREE.Material>(material: T): T {
    this.materials.add(material);
    return material;
  }
}
