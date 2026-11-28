import type { DecorPlacementState } from './types';

export type TankId = 'nano-20' | 'standard-30' | 'gallery-60';

export interface TankDefinition {
  id: TankId;
  name: string;
  capacityLiters: number;
  width: number;
  height: number;
  depth: number;
  maxFish: number;
}

export const TANKS: Record<TankId, TankDefinition> = {
  'nano-20': {
    id: 'nano-20',
    name: '20L 晨光小缸',
    capacityLiters: 20,
    width: 4.2,
    height: 2.6,
    depth: 2.4,
    maxFish: 3,
  },
  'standard-30': {
    id: 'standard-30',
    name: '30L 标准方缸',
    capacityLiters: 30,
    width: 6,
    height: 3.4,
    depth: 3,
    maxFish: 5,
  },
  'gallery-60': {
    id: 'gallery-60',
    name: '60L 自然草缸',
    capacityLiters: 60,
    width: 8.5,
    height: 4,
    depth: 3.8,
    maxFish: 8,
  },
};

export type FishSpeciesId =
  | 'guppy'
  | 'zebra-danio'
  | 'neon-tetra'
  | 'rummy-nose-tetra'
  | 'blue-eye-rasbora'
  | 'peppered-corydoras';

export type FishShape = 'guppy' | 'danio' | 'tetra' | 'rasbora' | 'corydoras';
export type FishBehavior = 'calm' | 'schooling' | 'shy' | 'bottom';

export interface FishSpeciesDefinition {
  id: FishSpeciesId;
  name: string;
  description: string;
  bodyColor: string;
  finColor: string;
  accentColor: string;
  speed: number;
  growthSeconds: number;
  adultScale: number;
  baseScale: number;
  shape: FishShape;
  behavior: FishBehavior;
  bodyHeight: number;
  bodyWidth: number;
}

export const FISH_SPECIES: Record<FishSpeciesId, FishSpeciesDefinition> = {
  guppy: {
    id: 'guppy',
    name: '孔雀鱼',
    description: '尾鳍轻摆、性情温和，喜欢在中上层慢慢巡游。',
    bodyColor: '#b7a174', finColor: '#c87952', accentColor: '#d8b75e',
    speed: 0.48, growthSeconds: 420, adultScale: 1.18, baseScale: 1,
    shape: 'guppy', behavior: 'calm', bodyHeight: 0.225, bodyWidth: 0.155,
  },
  'zebra-danio': {
    id: 'zebra-danio',
    name: '斑马鱼',
    description: '活跃的群游鱼，银蓝身体与深色条纹让它格外醒目。',
    bodyColor: '#9aafad', finColor: '#6f8e8b', accentColor: '#263f42',
    speed: 0.62, growthSeconds: 540, adultScale: 1.12, baseScale: 0.92,
    shape: 'danio', behavior: 'schooling', bodyHeight: 0.2, bodyWidth: 0.135,
  },
  'neon-tetra': {
    id: 'neon-tetra',
    name: '红绿灯鱼',
    description: '成群活动的小型灯鱼，蓝绿色侧线在柔和光线下闪烁。',
    bodyColor: '#7e9fa0', finColor: '#567b7e', accentColor: '#68b9b0',
    speed: 0.55, growthSeconds: 480, adultScale: 1.1, baseScale: 0.87,
    shape: 'tetra', behavior: 'schooling', bodyHeight: 0.225, bodyWidth: 0.155,
  },
  'rummy-nose-tetra': {
    id: 'rummy-nose-tetra',
    name: '红鼻剪刀',
    description: '喜欢结伴而行，吻部的红色与尾鳍斑纹很有辨识度。',
    bodyColor: '#b9c4b7', finColor: '#a99a82', accentColor: '#b84f43',
    speed: 0.57, growthSeconds: 510, adultScale: 1.08, baseScale: 0.86,
    shape: 'tetra', behavior: 'schooling', bodyHeight: 0.235, bodyWidth: 0.14,
  },
  'blue-eye-rasbora': {
    id: 'blue-eye-rasbora',
    name: '蓝眼鳉',
    description: '略为羞怯的群游鱼，会在水草附近停留再继续探索。',
    bodyColor: '#a8b09a', finColor: '#c0ad78', accentColor: '#4e8f9b',
    speed: 0.5, growthSeconds: 600, adultScale: 1.09, baseScale: 0.88,
    shape: 'rasbora', behavior: 'shy', bodyHeight: 0.205, bodyWidth: 0.13,
  },
  'peppered-corydoras': {
    id: 'peppered-corydoras',
    name: '咖啡鼠鱼',
    description: '贴着底砂活动的温和底栖鱼，为水景添一份细腻的动态。',
    bodyColor: '#9a927c', finColor: '#746f5e', accentColor: '#3e443d',
    speed: 0.38, growthSeconds: 660, adultScale: 1.13, baseScale: 0.9,
    shape: 'corydoras', behavior: 'bottom', bodyHeight: 0.19, bodyWidth: 0.16,
  },
};

export const INITIAL_SPECIES: FishSpeciesId[] = ['guppy', 'zebra-danio', 'neon-tetra'];

export type DecorKind = 'rock' | 'driftwood' | 'plant' | 'stone-cave' | 'anubias';

export interface DecorDefinition {
  name: string;
  width: number;
  depth: number;
  height: number;
  color: string;
  unlockHint: string;
}

export const DECOR_DEFINITIONS: Record<DecorKind, DecorDefinition> = {
  rock: { name: '溪石', width: 0.85, depth: 0.7, height: 0.55, color: '#5e6257', unlockHint: '初始素材' },
  driftwood: { name: '沉木', width: 1.35, depth: 0.42, height: 0.9, color: '#5d4935', unlockHint: '第一条鱼进入亚成鱼' },
  plant: { name: '水草', width: 0.5, depth: 0.45, height: 1.15, color: '#5f8250', unlockHint: '初始素材' },
  'stone-cave': { name: '石洞', width: 1.1, depth: 0.75, height: 0.7, color: '#696d60', unlockHint: '养出第一条成鱼' },
  anubias: { name: '水榕', width: 0.65, depth: 0.5, height: 0.8, color: '#557548', unlockHint: '发现 4 种鱼' },
};

export const INITIAL_DECOR_KINDS: DecorKind[] = ['rock', 'plant'];
export const MAX_PHOTOS = 8;
export const MAX_PHOTO_IMAGE_LENGTH = 260_000;

export const INITIAL_DECOR = [
  { id: 'rock-1', kind: 'rock', x: -1.3, z: -0.3, rotation: 0.2 },
  { id: 'rock-2', kind: 'rock', x: 2.2, z: -0.2, rotation: 1.8 },
  { id: 'wood-1', kind: 'driftwood', x: 0.25, z: -0.65, rotation: -0.55 },
  { id: 'plant-1', kind: 'plant', x: -2.55, z: -0.85, rotation: 0 },
  { id: 'plant-2', kind: 'plant', x: -1.9, z: -1.05, rotation: 0 },
  { id: 'plant-3', kind: 'plant', x: 2.35, z: -1.1, rotation: 0 },
  { id: 'plant-4', kind: 'plant', x: 1.55, z: -1.1, rotation: 0 },
] as const satisfies ReadonlyArray<DecorPlacementState>;
