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

export type FishSpeciesId = 'guppy' | 'zebra-danio' | 'neon-tetra';

export interface FishSpeciesDefinition {
  id: FishSpeciesId;
  name: string;
  bodyColor: string;
  finColor: string;
  accentColor: string;
  speed: number;
  growthSeconds: number;
  adultScale: number;
}

export const FISH_SPECIES: Record<FishSpeciesId, FishSpeciesDefinition> = {
  guppy: {
    id: 'guppy',
    name: '孔雀鱼',
    bodyColor: '#b7a174',
    finColor: '#c87952',
    accentColor: '#d8b75e',
    speed: 0.48,
    growthSeconds: 420,
    adultScale: 1.18,
  },
  'zebra-danio': {
    id: 'zebra-danio',
    name: '斑马鱼',
    bodyColor: '#9aafad',
    finColor: '#6f8e8b',
    accentColor: '#263f42',
    speed: 0.62,
    growthSeconds: 540,
    adultScale: 1.12,
  },
  'neon-tetra': {
    id: 'neon-tetra',
    name: '红绿灯鱼',
    bodyColor: '#7e9fa0',
    finColor: '#567b7e',
    accentColor: '#68b9b0',
    speed: 0.55,
    growthSeconds: 480,
    adultScale: 1.1,
  },
};

export const INITIAL_SPECIES: FishSpeciesId[] = ['guppy', 'zebra-danio', 'neon-tetra'];

export type DecorKind = 'rock' | 'driftwood' | 'plant';

export interface DecorDefinition {
  name: string;
  width: number;
  depth: number;
  height: number;
  color: string;
}

export const DECOR_DEFINITIONS: Record<DecorKind, DecorDefinition> = {
  rock: { name: '溪石', width: 0.85, depth: 0.7, height: 0.55, color: '#5e6257' },
  driftwood: { name: '沉木', width: 1.35, depth: 0.42, height: 0.9, color: '#5d4935' },
  plant: { name: '水草', width: 0.5, depth: 0.45, height: 1.15, color: '#5f8250' },
};

export const INITIAL_DECOR = [
  { id: 'rock-1', kind: 'rock', x: -1.3, z: -0.3, rotation: 0.2 },
  { id: 'rock-2', kind: 'rock', x: 2.2, z: -0.2, rotation: 1.8 },
  { id: 'wood-1', kind: 'driftwood', x: 0.25, z: -0.65, rotation: -0.55 },
  { id: 'plant-1', kind: 'plant', x: -2.55, z: -0.85, rotation: 0 },
  { id: 'plant-2', kind: 'plant', x: -1.9, z: -1.05, rotation: 0 },
  { id: 'plant-3', kind: 'plant', x: 2.35, z: -1.1, rotation: 0 },
  { id: 'plant-4', kind: 'plant', x: 1.55, z: -1.1, rotation: 0 },
] as const satisfies ReadonlyArray<DecorPlacementState>;
