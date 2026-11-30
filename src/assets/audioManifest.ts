/**
 * Resolves a public asset against the active deployment base so the GitHub
 * Pages build (/FishWatch/) and the dev server (/) load the same files.
 */
const assetUrl = (path: string): string =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;

export type AudioGroup = 'ambience' | 'sfx' | 'music';

export interface AudioCueDefinition {
  id: string;
  label: string;
  group: AudioGroup;
  src: string;
  volume: number;
  loop: boolean;
  description: string;
}

/** Low-level aquarium beds. Start with a lower volume than interaction SFX. */
export const AMBIENCE_CUES: AudioCueDefinition[] = [
  {
    id: 'underwater-flow',
    label: '水下水流',
    group: 'ambience',
    src: assetUrl('/audio/underwater-flow.wav'),
    volume: 0.32,
    loop: true,
    description: '16 秒无缝循环，低沉水流与柔和过滤声。',
  },
  {
    id: 'planted-tank',
    label: '水草缸',
    group: 'ambience',
    src: assetUrl('/audio/planted-tank.wav'),
    volume: 0.3,
    loop: true,
    description: '16 秒无缝循环，水流底色与细小、稀疏的气泡。',
  },
  {
    id: 'night-tank',
    label: '夜间鱼缸',
    group: 'ambience',
    src: assetUrl('/audio/night-tank.wav'),
    volume: 0.22,
    loop: true,
    description: '16 秒无缝循环，更安静的低频水流与极少量气泡。',
  },
];

export const MUSIC_CUES: AudioCueDefinition[] = [
  {
    id: 'background-music',
    label: '背景音乐',
    group: 'music',
    src: assetUrl('/audio/background-music.wav'),
    volume: 0.25,
    loop: true,
    description: '30 秒无缝循环，轻柔的五声音阶琶音与低频环境音。',
  },
];

/** Soft one-shot interaction sounds; mixed above the quieter ambience beds. */
export const SFX_CUES: AudioCueDefinition[] = [
  {
    id: 'feed-sprinkle',
    label: '撒入鱼粮',
    group: 'sfx',
    src: assetUrl('/audio/feed-sprinkle.wav'),
    volume: 0.55,
    loop: false,
    description: '轻柔的颗粒散落声，带有细微的沙质底噪。',
  },
  {
    id: 'pellet-drop',
    label: '鱼粮落水',
    group: 'sfx',
    src: assetUrl('/audio/pellet-drop.wav'),
    volume: 0.6,
    loop: false,
    description: '几颗鱼粮依次落水的低沉、圆润水声。',
  },
  {
    id: 'bubble-rise',
    label: '气泡上浮',
    group: 'sfx',
    src: assetUrl('/audio/bubble-rise.wav'),
    volume: 0.45,
    loop: false,
    description: '三颗由小到大、轻柔上浮的气泡。',
  },
  {
    id: 'filter-start',
    label: '过滤器启动',
    group: 'sfx',
    src: assetUrl('/audio/filter-start.wav'),
    volume: 0.42,
    loop: false,
    description: '低音量电机与水流逐渐启动，尾音平滑收束。',
  },
  {
    id: 'water-pour',
    label: '缓慢加水',
    group: 'sfx',
    src: assetUrl('/audio/water-pour.wav'),
    volume: 0.5,
    loop: false,
    description: '柔和的连续水流，夹杂少量细小气泡。',
  },
  {
    id: 'ui-confirm',
    label: '操作确认',
    group: 'sfx',
    src: assetUrl('/audio/ui-confirm.wav'),
    volume: 0.4,
    loop: false,
    description: '两个温和的短音，用于非紧急界面确认。',
  },
  {
    id: 'growth-chime',
    label: '成长提示',
    group: 'sfx',
    src: assetUrl('/audio/growth-chime.wav'),
    volume: 0.38,
    loop: false,
    description: '舒缓的五声音阶和弦，避免刺耳奖励提示音。',
  },
  {
    id: 'fish-gulp',
    label: '鱼儿吞食',
    group: 'sfx',
    src: assetUrl('/audio/fish-gulp.wav'),
    volume: 0.45,
    loop: false,
    description: '短促柔软的吸水声与一颗小气泡。',
  },
  {
    id: 'decor-place',
    label: '放置造景',
    group: 'sfx',
    src: assetUrl('/audio/decor-place.wav'),
    volume: 0.5,
    loop: false,
    description: '低沉的柔和接触声，带少量石砾落定余音。',
  },
  {
    id: 'photo-shutter',
    label: '拍照快门',
    group: 'sfx',
    src: assetUrl('/audio/photo-shutter.wav'),
    volume: 0.4,
    loop: false,
    description: '经过柔化的双击快门声，短促但不尖锐。',
  },
];

export const ALL_AUDIO_CUES: AudioCueDefinition[] = [...AMBIENCE_CUES, ...MUSIC_CUES, ...SFX_CUES];
