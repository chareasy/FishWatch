import type * as THREE from 'three';
import type { AquariumAssets } from './AquariumAssets';
import type { DecorAssetId } from './DecorFactory';
import { FISH_SPECIES, TANKS } from '../game/config';
import type { FishSpeciesId, TankId } from '../game/config';

export type ShowroomId = 'mats' | 'props' | 'fx' | 'render' | 'fish' | 'aquarium';

export function isShowroomId(value: string | null): value is ShowroomId {
  return value === 'mats' || value === 'props' || value === 'fx' || value === 'render' || value === 'fish' || value === 'aquarium';
}
export type EffectId = 'bubble-column' | 'feeding-shower' | 'caustic-light' | 'growth-sparkles' | 'filter-current' | 'night-plankton';

export interface ShowroomDefinition {
  id: ShowroomId;
  label: string;
  title: string;
  eyebrow: string;
  description: string;
}

export const SHOWROOMS: ShowroomDefinition[] = [
  { id: 'mats', label: '材质', title: '材质墙', eyebrow: 'Material Library', description: '统一自然水景的 PBR 材质语言，比较粗糙度、反射、透明度与表面细节。' },
  { id: 'props', label: '造景', title: '装饰陈列', eyebrow: 'Decor Collection', description: '可复用的沉木、岩石与水草模型，包含已接入玩法和后续扩展素材。' },
  { id: 'fx', label: '特效', title: '水景特效', eyebrow: 'Effect Studies', description: '由真实事件驱动的水泡、投喂、焦散、成长与过滤效果。' },
  { id: 'render', label: '画质', title: '画质预设', eyebrow: 'Render Profiles', description: '在同一水景上切换分辨率、阴影、曝光、环境光与水体表现。' },
  { id: 'fish', label: '鱼类', title: '鱼类图库', eyebrow: 'Fish Collection', description: '六种现有鱼类的成年体态、鳞片、鱼鳍与动态轮廓。' },
  { id: 'aquarium', label: '鱼缸', title: '鱼缸类型', eyebrow: 'Aquarium Collection', description: '20L、30L、60L 三种缸体的比例、柜体、玻璃与水景构图。' },
];

export interface MaterialAsset {
  id: string;
  name: string;
  description: string;
  tags: string[];
  material: (assets: AquariumAssets) => THREE.Material;
}

export const MATERIAL_ASSETS: MaterialAsset[] = [
  { id: 'substrate', name: '河砂底床', description: '细颗粒河砂与轻微凹凸，承托水景的暖色基底。', tags: ['粗糙', '程序纹理'], material: (a) => a.substrate },
  { id: 'rock', name: '溪石', description: '带顶点色变化的天然溪石，适合作为造景主石。', tags: ['岩石', '顶点色'], material: (a) => a.rock },
  { id: 'moss-stone', name: '苔石', description: '低粗糙度苔藓覆盖层与深色石面形成潮湿对比。', tags: ['岩石', '苔藓'], material: (a) => a.mossStone },
  { id: 'basalt', name: '玄武岩', description: '细密哑光火山岩，用于冷色、结构感更强的硬景。', tags: ['岩石', '哑光'], material: (a) => a.basalt },
  { id: 'driftwood', name: '沉木', description: '程序化木纹与柔和清漆，保留自然枝条的轮廓。', tags: ['木质', '程序纹理'], material: (a) => a.driftwood },
  { id: 'plant-leaf', name: '水草叶', description: '柔和绒面反射与双向叶片，适合成群实例化。', tags: ['植物', '绒面'], material: (a) => a.plantLeaf },
  { id: 'plant-leaf-gold', name: '金纹水榕', description: '偏金的叶脉与绿色叶面，用于水景视觉焦点。', tags: ['植物', '变体'], material: (a) => a.plantLeafGold },
  { id: 'frame', name: '阳极氧化框', description: '低粗糙度金属边框，与玻璃和硅胶形成材质分层。', tags: ['金属', '框架'], material: (a) => a.frame },
  { id: 'brushed-metal', name: '拉丝金属', description: '高金属度拉丝表面，适合设备面板与器材外壳。', tags: ['金属', '设备'], material: (a) => a.brushedMetal },
  { id: 'ceramic', name: '哑光陶瓷', description: '温润清漆与柔和反射，适合器材与装饰摆件。', tags: ['陶瓷', '清漆'], material: (a) => a.ceramic },
  { id: 'shell', name: '贝壳', description: '轻微虹彩的钙质表面，可作为底床细节与装饰。', tags: ['有机', '虹彩'], material: (a) => a.shell },
  { id: 'resin', name: '琥珀树脂', description: '深色高光树脂，用于沉木附件或器材点缀。', tags: ['树脂', '高光'], material: (a) => a.resin },
  { id: 'glass', name: '超白玻璃', description: '低不透明度、高清漆反射，保持缸内主体可读。', tags: ['透明', '玻璃'], material: (a) => a.glass },
  { id: 'water-surface', name: '水面', description: '动态法线与清漆反射叠加，呈现轻微水面起伏。', tags: ['透明', '动态法线'], material: (a) => a.waterSurface },
  { id: 'neon-tetra', name: '灯鱼鳞片', description: '蓝绿虹彩与清晰侧线，展示鱼类材质的细部变化。', tags: ['鱼类', '虹彩'], material: (a) => a.fishBody.get('neon-tetra')! },
];

export interface PropAsset {
  id: DecorAssetId;
  name: string;
  description: string;
  tags: string[];
  gameplayReady: boolean;
}

export const PROP_ASSETS: PropAsset[] = [
  { id: 'rock', name: '溪石', description: '现有玩法主石，轮廓稳定、适合组合放置。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'driftwood', name: '沉木', description: '多枝合并模型，提供自然纵向线条。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'plant', name: '水草', description: '实例化茎叶，可在游戏中轻微摇摆。', tags: ['水草', '已接入'], gameplayReady: true },
  { id: 'stone-cave', name: '石洞', description: '三块岩石构成的庇护空间，适合底栖与羞怯鱼类。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'anubias', name: '水榕', description: '宽叶低矮水草，提供休息与躲避区域。', tags: ['水草', '已接入'], gameplayReady: true },
  { id: 'moss-rock', name: '苔石', description: '覆盖细苔的圆石，适合作为前景视觉锚点。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'branch-arch', name: '沉木拱门', description: '双枝交叉形成的拱门，可框住缸内视线。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'fern', name: '水蕨', description: '更展开的叶片轮廓，用于丰富后景层次。', tags: ['水草', '已接入'], gameplayReady: true },
  { id: 'anubias-gold', name: '金纹水榕', description: '带金色叶脉的水榕变体，适合小面积点缀。', tags: ['水草', '已接入'], gameplayReady: true },
  { id: 'river-stone', name: '扁河石', description: '低矮圆润的河石，适合底床路径与浅水区。', tags: ['硬景', '已接入'], gameplayReady: true },
  { id: 'red-rock', name: '红纹石', description: '完成造景目标后解锁的暖色主石。', tags: ['硬景', '成就奖励'], gameplayReady: true },
  { id: 'hairgrass', name: '细叶草', description: '完成收藏目标后解锁的细叶后景草。', tags: ['水草', '成就奖励'], gameplayReady: true },
];

export interface FishAsset {
  id: FishSpeciesId;
  name: string;
  description: string;
  tags: string[];
}

export const FISH_ASSETS: FishAsset[] = (Object.keys(FISH_SPECIES) as FishSpeciesId[]).map((id) => ({
  id,
  name: FISH_SPECIES[id].name,
  description: FISH_SPECIES[id].description,
  tags: [FISH_SPECIES[id].behavior, FISH_SPECIES[id].shape],
}));

export interface TankAsset {
  id: TankId;
  name: string;
  description: string;
  tags: string[];
}

export const TANK_ASSETS: TankAsset[] = (Object.keys(TANKS) as TankId[]).map((id) => ({
  id,
  name: TANKS[id].name,
  description: `${TANKS[id].capacityLiters}L，最多 ${TANKS[id].maxFish} 条鱼；独立保存养成与造景进度。`,
  tags: [`${TANKS[id].capacityLiters}L`, `${TANKS[id].maxFish} 条鱼`],
}));

export const EFFECT_ASSETS: Array<{ id: EffectId; name: string; description: string; tags: string[] }> = [
  { id: 'bubble-column', name: '气泡上浮', description: '实例化气泡从气石附近上升，随高度缓慢放大。', tags: ['过滤', '实例化'] },
  { id: 'feeding-shower', name: '投喂颗粒', description: '鱼粮从水面散落，伴随轻微扩散与水纹。', tags: ['投喂', '事件'] },
  { id: 'caustic-light', name: '焦散光斑', description: '程序焦散贴图在底床缓慢流动，强化自然日照。', tags: ['光照', '循环'] },
  { id: 'growth-sparkles', name: '成长微光', description: '短促的金色微粒围绕鱼儿扩散，用于成长里程碑。', tags: ['成长', '奖励'] },
  { id: 'filter-current', name: '过滤水流', description: '沿曲线运动的细小气泡与透明流线，表现水体方向。', tags: ['过滤', '路径'] },
  { id: 'night-plankton', name: '夜航微粒', description: '低亮度悬浮微粒缓慢漂移，用于夜间生态氛围。', tags: ['夜间', '氛围'] },
];
