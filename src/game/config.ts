export type TankId = 'nano-20' | 'standard-30' | 'gallery-60';

export interface TankDefinition {
  id: TankId;
  name: string;
  capacityLiters: number;
  width: number;
  height: number;
  depth: number;
}

export const TANKS: Record<TankId, TankDefinition> = {
  'nano-20': {
    id: 'nano-20',
    name: '20L 晨光小缸',
    capacityLiters: 20,
    width: 4.2,
    height: 2.6,
    depth: 2.4,
  },
  'standard-30': {
    id: 'standard-30',
    name: '30L 标准方缸',
    capacityLiters: 30,
    width: 6,
    height: 3.4,
    depth: 3,
  },
  'gallery-60': {
    id: 'gallery-60',
    name: '60L 自然草缸',
    capacityLiters: 60,
    width: 8.5,
    height: 4,
    depth: 3.8,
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
}

export const FISH_SPECIES: Record<FishSpeciesId, FishSpeciesDefinition> = {
  guppy: {
    id: 'guppy',
    name: '孔雀鱼',
    bodyColor: '#b7a174',
    finColor: '#c87952',
    accentColor: '#d8b75e',
    speed: 0.48,
  },
  'zebra-danio': {
    id: 'zebra-danio',
    name: '斑马鱼',
    bodyColor: '#9aafad',
    finColor: '#6f8e8b',
    accentColor: '#263f42',
    speed: 0.62,
  },
  'neon-tetra': {
    id: 'neon-tetra',
    name: '红绿灯鱼',
    bodyColor: '#7e9fa0',
    finColor: '#567b7e',
    accentColor: '#68b9b0',
    speed: 0.55,
  },
};

export const INITIAL_SPECIES: FishSpeciesId[] = ['guppy', 'zebra-danio', 'neon-tetra'];
