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
  | 'peppered-corydoras'
  | 'cherry-barb'
  | 'honey-gourami';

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
}

export const FISH_SPECIES: Record<FishSpeciesId, FishSpeciesDefinition> = {
  guppy: {
    id: 'guppy',
    name: '孔雀鱼',
    description: '尾鳍轻摆、性情温和，喜欢在中上层慢慢巡游。',
    bodyColor: '#b7a174', finColor: '#c87952', accentColor: '#d8b75e',
    speed: 0.48, growthSeconds: 420, adultScale: 1.18, baseScale: 1,
    shape: 'guppy', behavior: 'calm',
  },
  'zebra-danio': {
    id: 'zebra-danio',
    name: '斑马鱼',
    description: '活跃的群游鱼，银蓝身体与深色条纹让它格外醒目。',
    bodyColor: '#9aafad', finColor: '#6f8e8b', accentColor: '#263f42',
    speed: 0.62, growthSeconds: 540, adultScale: 1.12, baseScale: 0.92,
    shape: 'danio', behavior: 'schooling',
  },
  'neon-tetra': {
    id: 'neon-tetra',
    name: '红绿灯鱼',
    description: '成群活动的小型灯鱼，蓝绿色侧线在柔和光线下闪烁。',
    bodyColor: '#7e9fa0', finColor: '#567b7e', accentColor: '#68b9b0',
    speed: 0.55, growthSeconds: 480, adultScale: 1.1, baseScale: 0.87,
    shape: 'tetra', behavior: 'schooling',
  },
  'rummy-nose-tetra': {
    id: 'rummy-nose-tetra',
    name: '红鼻剪刀',
    description: '喜欢结伴而行，吻部的红色与尾鳍斑纹很有辨识度。',
    bodyColor: '#b9c4b7', finColor: '#a99a82', accentColor: '#b84f43',
    speed: 0.57, growthSeconds: 510, adultScale: 1.08, baseScale: 0.86,
    shape: 'tetra', behavior: 'schooling',
  },
  'blue-eye-rasbora': {
    id: 'blue-eye-rasbora',
    name: '蓝眼鳉',
    description: '略为羞怯的群游鱼，会在水草附近停留再继续探索。',
    bodyColor: '#a8b09a', finColor: '#c0ad78', accentColor: '#4e8f9b',
    speed: 0.5, growthSeconds: 600, adultScale: 1.09, baseScale: 0.88,
    shape: 'rasbora', behavior: 'shy',
  },
  'peppered-corydoras': {
    id: 'peppered-corydoras',
    name: '咖啡鼠鱼',
    description: '贴着底砂活动的温和底栖鱼，为水景添一份细腻的动态。',
    bodyColor: '#9a927c', finColor: '#746f5e', accentColor: '#3e443d',
    speed: 0.38, growthSeconds: 660, adultScale: 1.13, baseScale: 0.9,
    shape: 'corydoras', behavior: 'bottom',
  },
  'cherry-barb': {
    id: 'cherry-barb',
    name: '樱桃灯鱼',
    description: '小巧活泼的群游灯鱼，成熟后呈现温暖的樱桃红色。',
    bodyColor: '#b98472', finColor: '#8f5f52', accentColor: '#d76d58',
    speed: 0.59, growthSeconds: 500, adultScale: 1.05, baseScale: 0.82,
    shape: 'tetra', behavior: 'schooling',
  },
  'honey-gourami': {
    id: 'honey-gourami',
    name: '蜜桃丝足鱼',
    description: '性情温和的丝足鱼，细长腹鳍轻轻摆动，喜欢在中层巡游。',
    bodyColor: '#c2a172', finColor: '#a96e56', accentColor: '#e0b66a',
    speed: 0.42, growthSeconds: 620, adultScale: 1.2, baseScale: 0.95,
    shape: 'guppy', behavior: 'calm',
  },
};

export const INITIAL_SPECIES: FishSpeciesId[] = ['guppy', 'zebra-danio', 'neon-tetra'];

export type DecorKind = 'rock' | 'driftwood' | 'plant' | 'stone-cave' | 'anubias' | 'moss-rock' | 'branch-arch' | 'fern' | 'anubias-gold' | 'river-stone' | 'red-rock' | 'hairgrass';

export interface DecorDefinition {
  name: string;
  width: number;
  depth: number;
  height: number;
  color: string;
  unlockHint: string;
  layer?: 'foreground' | 'midground' | 'background';
}

export const DECOR_DEFINITIONS: Record<DecorKind, DecorDefinition> = {
  rock: { name: '溪石', width: 0.85, depth: 0.7, height: 0.55, color: '#5e6257', unlockHint: '初始素材', layer: 'midground' },
  driftwood: { name: '沉木', width: 1.35, depth: 0.42, height: 0.9, color: '#5d4935', unlockHint: '第一条鱼进入亚成鱼', layer: 'midground' },
  plant: { name: '水草', width: 0.5, depth: 0.45, height: 1.15, color: '#5f8250', unlockHint: '初始素材', layer: 'background' },
  'stone-cave': { name: '石洞', width: 1.1, depth: 0.75, height: 0.7, color: '#696d60', unlockHint: '养出第一条成鱼', layer: 'midground' },
  anubias: { name: '水榕', width: 0.65, depth: 0.5, height: 0.8, color: '#557548', unlockHint: '发现 4 种鱼', layer: 'midground' },
  'moss-rock': { name: '苔石', width: 0.72, depth: 0.56, height: 0.62, color: '#6b7065', unlockHint: '养出 3 条成鱼', layer: 'foreground' },
  'branch-arch': { name: '沉木拱门', width: 1.2, depth: 0.6, height: 1.1, color: '#5d4935', unlockHint: '发现 5 种鱼', layer: 'midground' },
  fern: { name: '水蕨', width: 0.7, depth: 0.6, height: 1.3, color: '#5f8250', unlockHint: '养出 5 条成鱼', layer: 'background' },
  'anubias-gold': { name: '金纹水榕', width: 0.55, depth: 0.45, height: 0.72, color: '#7a8a50', unlockHint: '发现 6 种鱼', layer: 'foreground' },
  'river-stone': { name: '扁河石', width: 0.78, depth: 0.52, height: 0.24, color: '#8a8578', unlockHint: '养出 2 条成鱼', layer: 'foreground' },
  'red-rock': { name: '红纹石', width: 0.68, depth: 0.5, height: 0.46, color: '#8e6455', unlockHint: '完成「造景练习」目标', layer: 'foreground' },
  hairgrass: { name: '细叶草', width: 0.55, depth: 0.42, height: 1.05, color: '#76915b', unlockHint: '完成「水景收藏」目标', layer: 'background' },
};

export const ALL_DECOR_KINDS = Object.keys(DECOR_DEFINITIONS) as DecorKind[];

// Every piece is available from the start; the defs keep their unlock hints for
// flavour, but placement no longer gates on progression.
export const INITIAL_DECOR_KINDS: DecorKind[] = [...ALL_DECOR_KINDS];

export type SubstrateKind = 'sand' | 'gravel' | 'soil';

export interface SubstrateDefinition {
  name: string;
  color: string;
  gravelColor: string;
}

export const SUBSTRATE_DEFINITIONS: Record<SubstrateKind, SubstrateDefinition> = {
  sand: { name: '河砂', color: '#d4c9a8', gravelColor: '#807965' },
  gravel: { name: '黑砂', color: '#3a3a3a', gravelColor: '#2a2a2a' },
  soil: { name: '营养泥', color: '#5c4a3a', gravelColor: '#4a3a2a' },
};

export const INITIAL_SUBSTRATE: SubstrateKind = 'sand';

export const TANK_DECOR_LIMITS: Record<TankId, number> = {
  'nano-20': 12,
  'standard-30': 18,
  'gallery-60': 24,
};

export interface AquascapeTemplate {
  id: string;
  name: string;
  description: string;
  decor: Array<Omit<DecorPlacementState, 'id'>>;
  substrate: SubstrateKind;
}

export const AQUASCAPE_TEMPLATES: AquascapeTemplate[] = [
  {
    id: 'forest-stream',
    name: '林间溪流',
    description: '沉木与苔石构成自然河岸，水草在后景摇曳。',
    substrate: 'sand',
    decor: [
      { kind: 'driftwood', x: 0, z: -0.5, rotation: 0.3 },
      { kind: 'moss-rock', x: -1.2, z: -0.3, rotation: 0 },
      { kind: 'moss-rock', x: 1.1, z: -0.4, rotation: 1.2 },
      { kind: 'plant', x: -1.8, z: -0.8, rotation: 0 },
      { kind: 'plant', x: -1.4, z: -0.9, rotation: 0 },
      { kind: 'plant', x: 1.6, z: -0.7, rotation: 0 },
      { kind: 'plant', x: 2.0, z: -0.8, rotation: 0 },
      { kind: 'river-stone', x: -0.5, z: 0.2, rotation: 0.5 },
      { kind: 'river-stone', x: 0.6, z: 0.3, rotation: 1.1 },
    ],
  },
  {
    id: 'rock-valley',
    name: '岩谷静水',
    description: '溪石堆叠成山谷，石洞提供庇护，水榕点缀其间。',
    substrate: 'gravel',
    decor: [
      { kind: 'rock', x: -1.5, z: -0.4, rotation: 0.2 },
      { kind: 'rock', x: -1.2, z: -0.6, rotation: 1.5 },
      { kind: 'rock', x: 1.4, z: -0.5, rotation: 0.8 },
      { kind: 'rock', x: 1.7, z: -0.3, rotation: 2.1 },
      { kind: 'stone-cave', x: 0, z: -0.7, rotation: 0 },
      { kind: 'anubias', x: -0.8, z: -0.2, rotation: 0 },
      { kind: 'anubias', x: 0.9, z: -0.3, rotation: 0.4 },
      { kind: 'river-stone', x: -0.3, z: 0.4, rotation: 0.7 },
      { kind: 'river-stone', x: 0.4, z: 0.5, rotation: 1.3 },
    ],
  },
  {
    id: 'grass-meadow',
    name: '草坪游境',
    description: '水草与水蕨形成绿色草原，扁河石铺就小径。',
    substrate: 'soil',
    decor: [
      { kind: 'plant', x: -2.0, z: -0.9, rotation: 0 },
      { kind: 'plant', x: -1.5, z: -1.0, rotation: 0 },
      { kind: 'plant', x: -1.0, z: -0.8, rotation: 0 },
      { kind: 'fern', x: 0, z: -0.9, rotation: 0 },
      { kind: 'plant', x: 1.0, z: -0.8, rotation: 0 },
      { kind: 'plant', x: 1.5, z: -1.0, rotation: 0 },
      { kind: 'plant', x: 2.0, z: -0.9, rotation: 0 },
      { kind: 'river-stone', x: -0.6, z: 0.3, rotation: 0.4 },
      { kind: 'river-stone', x: 0, z: 0.5, rotation: 0.9 },
      { kind: 'river-stone', x: 0.6, z: 0.3, rotation: 1.5 },
    ],
  },
  {
    id: 'moss-island',
    name: '苔藓小岛',
    description: '苔石与金纹水榕构成前景岛屿，沉木拱门框住视线。',
    substrate: 'sand',
    decor: [
      { kind: 'moss-rock', x: -1.0, z: 0.2, rotation: 0 },
      { kind: 'moss-rock', x: -0.6, z: 0.4, rotation: 0.8 },
      { kind: 'moss-rock', x: 0.8, z: 0.3, rotation: 1.5 },
      { kind: 'moss-rock', x: 1.2, z: 0.5, rotation: 2.2 },
      { kind: 'anubias-gold', x: -0.8, z: 0.0, rotation: 0 },
      { kind: 'anubias-gold', x: 1.0, z: 0.1, rotation: 0.5 },
      { kind: 'branch-arch', x: 0, z: -0.6, rotation: 0 },
      { kind: 'plant', x: -1.8, z: -0.8, rotation: 0 },
      { kind: 'plant', x: 1.8, z: -0.8, rotation: 0 },
    ],
  },
  {
    id: 'red-stone-bank',
    name: '赤石浅滩',
    description: '红纹石沿底砂铺成浅滩，细叶草在后景形成柔和遮挡。',
    substrate: 'sand',
    decor: [
      { kind: 'red-rock', x: -1.6, z: -0.2, rotation: 0.3 },
      { kind: 'red-rock', x: -1.2, z: 0.1, rotation: 1.4 },
      { kind: 'red-rock', x: 1.3, z: -0.3, rotation: 0.8 },
      { kind: 'hairgrass', x: -2.1, z: -0.8, rotation: 0 },
      { kind: 'hairgrass', x: 1.8, z: -0.7, rotation: 0 },
      { kind: 'river-stone', x: 0, z: 0.5, rotation: 0.6 },
      { kind: 'river-stone', x: 0.7, z: 0.4, rotation: 1.2 },
    ],
  },
  {
    id: 'soft-meadow',
    name: '柔光草庭',
    description: '细叶草与水榕围出安静的绿色庭院，适合观察羞怯鱼。',
    substrate: 'soil',
    decor: [
      { kind: 'hairgrass', x: -2.1, z: -0.9, rotation: 0 },
      { kind: 'hairgrass', x: -1.5, z: -1.0, rotation: 0 },
      { kind: 'hairgrass', x: 1.5, z: -0.9, rotation: 0 },
      { kind: 'hairgrass', x: 2.1, z: -0.8, rotation: 0 },
      { kind: 'anubias', x: -0.7, z: -0.3, rotation: 0.3 },
      { kind: 'anubias', x: 0.8, z: -0.2, rotation: 0.7 },
      { kind: 'river-stone', x: -0.4, z: 0.5, rotation: 0.5 },
      { kind: 'river-stone', x: 0.5, z: 0.4, rotation: 1.1 },
    ],
  },
];
export type StageGoalMetric = 'fish' | 'fed' | 'filters' | 'waterChanges' | 'decorPlaced' | 'adults' | 'photos' | 'species';

export interface StageGoalDefinition {
  id: string;
  title: string;
  description: string;
  metric: StageGoalMetric;
  target: number;
  reward: string;
}

export const STAGE_GOALS: StageGoalDefinition[] = [
  { id: 'first-fish', title: '初来乍到', description: '选择一种鱼，让第一口水景住进居民。', metric: 'fish', target: 1, reward: '成长观察家' },
  { id: 'regular-feeding', title: '规律投喂', description: '累计投喂 5 次，观察鱼儿聚会。', metric: 'fed', target: 5, reward: '安心养护' },
  { id: 'clear-water', title: '清爽水质', description: '完成 2 次换水，让水景保持舒适。', metric: 'waterChanges', target: 2, reward: '赤石浅滩主题' },
  { id: 'decor-practice', title: '造景练习', description: '累计放置 5 件造景素材。', metric: 'decorPlaced', target: 5, reward: '红纹石' },
  { id: 'first-adult', title: '观察成长', description: '养出 1 条成鱼。', metric: 'adults', target: 1, reward: '细叶草' },
  { id: 'photo-keeper', title: '水景收藏', description: '收藏 2 张水景照片。', metric: 'photos', target: 2, reward: '柔光草庭主题' },
  { id: 'species-collector', title: '鱼类收藏家', description: '发现 6 种不同的鱼。', metric: 'species', target: 6, reward: '水景收藏家' },
];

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
