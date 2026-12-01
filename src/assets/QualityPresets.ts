export type QualityPresetId = 'eco' | 'balanced' | 'high' | 'cinematic';
export type QualityAntialias = 'none' | 'fxaa' | 'smaa';

export interface QualityPreset {
  id: QualityPresetId;
  name: string;
  description: string;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  exposure: number;
  environmentIntensity: number;
  fogNear: number;
  fogFar: number;
  waterOpacity: number;
  suspendedParticles: boolean;
  postProcessing: boolean;
  bloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  antialias: QualityAntialias;
  vignette: number;
  grain: number;
  saturation: number;
  contrast: number;
  target: string;
  tags: string[];
}

export const QUALITY_PRESETS: QualityPreset[] = [
  {
    id: 'eco', name: '节能', description: '关闭后期与实时阴影，限制像素比，适合长时间挂机与低功耗设备。',
    maxDpr: 1, shadows: false, shadowMapSize: 256, exposure: 0.74, environmentIntensity: 0.34,
    fogNear: 19, fogFar: 48, waterOpacity: 0.17, suspendedParticles: false,
    postProcessing: false, bloom: false, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1,
    antialias: 'none', vignette: 0, grain: 0, saturation: 1, contrast: 1,
    target: '低功耗设备', tags: ['DPR 1.0', '无阴影', '省电'],
  },
  {
    id: 'balanced', name: '均衡', description: '动态水面、轻量后期与接触阴影，适合主流桌面和手机。',
    maxDpr: 1.5, shadows: false, shadowMapSize: 512, exposure: 0.78, environmentIntensity: 0.4,
    fogNear: 24, fogFar: 56, waterOpacity: 0.13, suspendedParticles: true,
    postProcessing: true, bloom: true, bloomStrength: 0.12, bloomRadius: 0.22, bloomThreshold: 0.97,
    antialias: 'fxaa', vignette: 0.12, grain: 0.002, saturation: 1.03, contrast: 1.02,
    target: '主流桌面与手机', tags: ['DPR 1.5', '轻量后期', '推荐'],
  },
  {
    id: 'high', name: '高清', description: '更高分辨率、清晰阴影、SMAA 与更强光效，突出玻璃和鱼鳞细节。',
    maxDpr: 1.75, shadows: true, shadowMapSize: 2048, exposure: 0.84, environmentIntensity: 0.48,
    fogNear: 27, fogFar: 61, waterOpacity: 0.1, suspendedParticles: true,
    postProcessing: true, bloom: true, bloomStrength: 0.16, bloomRadius: 0.24, bloomThreshold: 0.97,
    antialias: 'smaa', vignette: 0.15, grain: 0.003, saturation: 1.05, contrast: 1.04,
    target: '独立显卡与高端手机', tags: ['DPR 1.75', 'SMAA', '高清'],
  },
  {
    id: 'cinematic', name: '影院', description: '最高光影与环境反射质量，适合拍照模式与高性能桌面设备。',
    maxDpr: 2, shadows: true, shadowMapSize: 2048, exposure: 0.9, environmentIntensity: 0.52,
    fogNear: 30, fogFar: 68, waterOpacity: 0.075, suspendedParticles: true,
    postProcessing: true, bloom: true, bloomStrength: 0.2, bloomRadius: 0.26, bloomThreshold: 0.95,
    antialias: 'smaa', vignette: 0.2, grain: 0.005, saturation: 1.07, contrast: 1.06,
    target: '拍照与高性能桌面', tags: ['DPR 2.0', '影院光效', '拍照'],
  },
];

export function getQualityPreset(id: string): QualityPreset {
  return QUALITY_PRESETS.find((preset) => preset.id === id) ?? QUALITY_PRESETS[1];
}
