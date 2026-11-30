import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { QualityPreset } from '../assets/QualityPresets';

const GradeShader = {
  name: 'AquariumGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.3 },
    uGrain: { value: 0.003 },
    uSaturation: { value: 1.05 },
    uContrast: { value: 1.04 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uTime;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      color.rgb = mix(vec3(luma), color.rgb, uSaturation);
      color.rgb = (color.rgb - 0.5) * uContrast + 0.5;

      float distanceFromCenter = distance(vUv, vec2(0.5));
      float vignette = smoothstep(1.18, 0.52, distanceFromCenter);
      color.rgb *= mix(1.0, vignette, uVignette);

      float grain = hash(vUv * 1024.0 + fract(uTime * 13.0)) - 0.5;
      color.rgb += grain * uGrain;

      gl_FragColor = vec4(max(color.rgb, vec3(0.0)), color.a);
    }
  `,
};

export interface GradeBias {
  vignetteScale: number;
  saturation: number;
  contrast: number;
}

export const NEUTRAL_GRADE_BIAS: GradeBias = { vignetteScale: 1, saturation: 0, contrast: 1 };

export interface RenderPipelineDiagnostics {
  enabled: boolean;
  bloom: boolean;
  antialias: 'none' | 'fxaa' | 'smaa';
  vignette: number;
  grain: number;
}

export class RenderPipeline {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly fxaaPass: FXAAPass;
  private readonly smaaPass: SMAAPass;
  private readonly gradePass: ShaderPass;
  private readonly outputPass: OutputPass;
  private preset: QualityPreset | null = null;
  private gradeBias: GradeBias = { ...NEUTRAL_GRADE_BIAS };
  private enabled = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    renderer.info.autoReset = false;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.3, 0.86);
    this.fxaaPass = new FXAAPass();
    this.smaaPass = new SMAAPass();
    this.gradePass = new ShaderPass(GradeShader);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.fxaaPass);
    this.composer.addPass(this.smaaPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(this.outputPass);
    this.setSize();
  }

  applyPreset(preset: QualityPreset): void {
    this.preset = preset;
    this.enabled = preset.postProcessing;
    this.bloomPass.enabled = this.enabled && preset.bloom;
    this.bloomPass.strength = preset.bloomStrength;
    this.bloomPass.radius = preset.bloomRadius;
    this.bloomPass.threshold = preset.bloomThreshold;
    this.fxaaPass.enabled = this.enabled && preset.antialias === 'fxaa';
    this.smaaPass.enabled = this.enabled && preset.antialias === 'smaa';
    this.applyGrade();
  }

  /** Ambience presets bias the shared grade without editing each quality preset. */
  setGradeBias(bias: Partial<GradeBias>): void {
    this.gradeBias = { ...this.gradeBias, ...bias };
    this.applyGrade();
  }

  private applyGrade(): void {
    if (!this.preset) return;
    this.gradePass.uniforms.uVignette.value = this.preset.vignette * this.gradeBias.vignetteScale;
    this.gradePass.uniforms.uGrain.value = this.preset.grain;
    this.gradePass.uniforms.uSaturation.value = this.preset.saturation + this.gradeBias.saturation;
    this.gradePass.uniforms.uContrast.value = this.preset.contrast * this.gradeBias.contrast;
  }

  setSize(): void {
    const canvas = this.renderer.domElement;
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  render(deltaSeconds = 0): void {
    this.renderer.info.reset();
    if (!this.enabled) {
      this.renderer.render(this.renderPass.scene, this.renderPass.camera);
      return;
    }
    this.gradePass.uniforms.uTime.value += deltaSeconds;
    this.composer.render(deltaSeconds);
  }

  diagnostics(): RenderPipelineDiagnostics {
    return {
      enabled: this.enabled,
      bloom: this.bloomPass.enabled,
      antialias: this.preset?.antialias ?? 'none',
      vignette: this.preset?.vignette ?? 0,
      grain: this.preset?.grain ?? 0,
    };
  }

  dispose(): void {
    this.composer.dispose();
    for (const pass of [this.renderPass, this.bloomPass, this.fxaaPass, this.smaaPass, this.gradePass, this.outputPass]) {
      pass.dispose?.();
    }
  }
}
