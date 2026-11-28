export type QualityPresetId = 'eco' | 'balanced' | 'high' | 'cinematic';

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
  target: string;
  tags: string[];
}

export const QUALITY_PRESETS: QualityPreset[] = [
  {
    id: 'eco', name: '节能', description: '关闭实时阴影并限制像素比，适合集成显卡、笔记本省电模式与长时间挂机。',
    maxDpr: 1, shadows: false, shadowMapSize: 256, exposure: 1.0, environmentIntensity: 0.38,
    fogNear: 19, fogFar: 36, waterOpacity: 0.17, suspendedParticles: false, target: '低功耗设备',
    tags: ['DPR 1.0', '无阴影', '省电'],
  },
  {
    id: 'balanced', name: '均衡', description: '保留柔和阴影、动态水面与基础微粒，在清晰度和性能之间取得平衡。',
    maxDpr: 1.5, shadows: true, shadowMapSize: 512, exposure: 1.08, environmentIntensity: 0.5,
    fogNear: 24, fogFar: 44, waterOpacity: 0.13, suspendedParticles: true, target: '主流桌面与手机',
    tags: ['DPR 1.5', '512 阴影', '推荐'],
  },
  {
    id: 'high', name: '高清', description: '更高像素比与阴影分辨率，增强玻璃、金属和鱼鳞的细节。',
    maxDpr: 2, shadows: true, shadowMapSize: 1024, exposure: 1.12, environmentIntensity: 0.62,
    fogNear: 27, fogFar: 49, waterOpacity: 0.1, suspendedParticles: true, target: '独立显卡与高端手机',
    tags: ['DPR 2.0', '1024 阴影', '高清'],
  },
  {
    id: 'cinematic', name: '影院', description: '最高阴影与环境反射质量，适合拍照模式与高性能桌面设备。',
    maxDpr: 2, shadows: true, shadowMapSize: 2048, exposure: 1.18, environmentIntensity: 0.72,
    fogNear: 30, fogFar: 56, waterOpacity: 0.075, suspendedParticles: true, target: '拍照与高性能桌面',
    tags: ['DPR 2.0', '2048 阴影', '拍照'],
  },
];
