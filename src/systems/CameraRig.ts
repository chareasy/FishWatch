import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { TankDefinition } from '../game/config';

export class CameraRig {
  private readonly controls: OrbitControls;
  private readonly defaultPosition = new THREE.Vector3();
  private readonly defaultTarget: THREE.Vector3;
  private readonly viewDirection = new THREE.Vector3(1.05, 0.85, 3.15).normalize();
  private readonly cameraOffset = new THREE.Vector3();
  private lastAspect = 0;
  private fitDistance = 0;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement,
    private tank: TankDefinition,
  ) {
    this.defaultTarget = new THREE.Vector3(0, tank.height * 0.46, 0);
    this.controls = new OrbitControls(camera, canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = tank.width * 0.85;
    this.controls.minPolarAngle = 0.35;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.8;
    this.updateFraming(true);
  }

  setTank(tank: TankDefinition): void {
    this.tank = tank;
    this.defaultTarget.set(0, tank.height * 0.46, 0);
    this.controls.target.copy(this.defaultTarget);
    this.controls.minDistance = tank.width * 0.85;
    this.updateFraming(true);
    this.reset();
  }

  update(): void {
    this.updateFraming(false);
    this.controls.update();
  }

  reset(): void {
    const dampingEnabled = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.target.copy(this.defaultTarget);
    this.controls.object.position.copy(this.defaultPosition);
    this.controls.update();
    this.controls.enableDamping = dampingEnabled;
  }

  dispose(): void {
    this.controls.dispose();
  }

  private updateFraming(force: boolean): void {
    if (!force && Math.abs(this.camera.aspect - this.lastAspect) < 0.001) return;
    this.lastAspect = this.camera.aspect;

    const halfFovTangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const fitHeight = (this.tank.height * 0.78) / (2 * halfFovTangent);
    const fitWidth = (this.tank.width * 1.2) / (2 * halfFovTangent * this.camera.aspect);
    const previousFitDistance = this.fitDistance;
    this.fitDistance = Math.max(this.tank.depth * 3.5, fitHeight, fitWidth) * 1.18;
    this.controls.maxDistance = this.fitDistance * 1.8;
    this.defaultPosition.copy(this.defaultTarget).addScaledVector(this.viewDirection, this.fitDistance);

    this.cameraOffset.copy(this.camera.position).sub(this.controls.target);
    if (force || previousFitDistance <= 0) {
      this.camera.position.copy(this.defaultPosition);
    } else {
      const zoomRatio = Math.max(0.1, this.cameraOffset.length() / previousFitDistance);
      this.cameraOffset.setLength(this.fitDistance * zoomRatio);
      this.camera.position.copy(this.controls.target).add(this.cameraOffset);
    }
  }
}
