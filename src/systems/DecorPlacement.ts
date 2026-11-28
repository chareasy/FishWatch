import * as THREE from 'three';
import { DECOR_DEFINITIONS } from '../game/config';
import type { DecorKind, TankDefinition } from '../game/config';
import type { GameIntent } from '../game/types';
import type { DecorField } from '../entities/DecorField';

export class DecorPlacement {
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  private readonly point = new THREE.Vector3();
  private readonly downPoint = new THREE.Vector2();
  private readonly dragOffset = new THREE.Vector3();
  private readonly keyboardPoint = new THREE.Vector2(0, 0.75);
  private activeKind: DecorKind | null = null;
  private selectedId: string | null = null;
  private draggingId: string | null = null;
  private editing = false;
  private activePointerId: number | null = null;
  private snapEnabled = true;
  private readonly snapGrid = 0.25;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly camera: THREE.Camera,
    private tank: TankDefinition,
    private readonly field: DecorField,
    private readonly onIntent: (intent: GameIntent) => void,
    private readonly placementIssue: (
      kind: DecorKind,
      x: number,
      z: number,
      rotation?: number,
      excludedId?: string,
    ) => string | null,
  ) {
    canvas.addEventListener('pointerdown', this.onPointerDown, true);
    canvas.addEventListener('pointermove', this.onPointerMove, true);
    canvas.addEventListener('pointerup', this.onPointerUp, true);
    canvas.addEventListener('pointercancel', this.onPointerCancel, true);
    window.addEventListener('keydown', this.onKeyDown);
  }

  setTank(tank: TankDefinition): void {
    this.tank = tank;
    this.cancelDrag();
    this.field.hideGhost();
    this.keyboardPoint.set(0, 0.75);
  }

  setEditing(enabled: boolean): void {
    this.editing = enabled;
    if (!enabled) this.cancelDrag();
  }

  setTool(kind: DecorKind | null): void {
    this.activeKind = kind;
    if (!kind) {
      this.field.hideGhost();
    } else {
      this.keyboardPoint.set(0, 0.75);
      this.canvas.focus({ preventScroll: true });
      this.showKeyboardGhost();
    }
  }

  select(id: string | null): void {
    this.selectedId = id;
    this.field.setSelection(id);
    if (id) this.canvas.focus({ preventScroll: true });
  }

  getTool(): DecorKind | null {
    return this.activeKind;
  }

  getSelectedId(): string | null {
    return this.selectedId;
  }

  setSnapEnabled(enabled: boolean): void {
    this.snapEnabled = enabled;
  }

  private snap(value: number): number {
    if (!this.snapEnabled) return value;
    return Math.round(value / this.snapGrid) * this.snapGrid;
  }

  projectPoint(x: number, z: number): { x: number; y: number } {
    const projected = new THREE.Vector3(x, 0.1, z).project(this.camera);
    const bounds = this.canvas.getBoundingClientRect();
    return {
      x: bounds.left + (projected.x + 1) * bounds.width / 2,
      y: bounds.top + (1 - projected.y) * bounds.height / 2,
    };
  }

  dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown, true);
    this.canvas.removeEventListener('pointermove', this.onPointerMove, true);
    this.canvas.removeEventListener('pointerup', this.onPointerUp, true);
    this.canvas.removeEventListener('pointercancel', this.onPointerCancel, true);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    if (!this.editing || event.button !== 0) return;
    if (this.activePointerId !== null) {
      event.stopImmediatePropagation();
      event.preventDefault();
      return;
    }
    this.updateRay(event);
    const hit = this.activeKind ? null : this.pickDecor();
    this.activePointerId = event.pointerId;
    if (!hit && !this.activeKind) {
      this.onIntent({ type: 'select-decor', id: null });
      return;
    }
    event.stopImmediatePropagation();
    event.preventDefault();
    this.canvas.setPointerCapture(event.pointerId);
    this.downPoint.set(event.clientX, event.clientY);

    if (hit) {
      this.draggingId = hit.id;
      this.selectedId = hit.id;
      this.field.setSelection(hit.id);
      this.onIntent({ type: 'select-decor', id: hit.id });
      this.dragOffset.set(hit.x, 0, hit.z);
      if (this.rayToPlane()) this.dragOffset.sub(this.point);
    } else {
      this.draggingId = null;
      this.updateGhost();
    }
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    if (!this.editing || (this.activePointerId !== null && event.pointerId !== this.activePointerId)) return;
    this.updateRay(event);
    if (this.activePointerId !== null || this.activeKind) this.updateGhost();
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    if (this.activePointerId === null || event.pointerId !== this.activePointerId) return;
    if (this.draggingId || this.activeKind) event.stopImmediatePropagation();
    this.activePointerId = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    this.updateRay(event);
    const moved = this.downPoint.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 5;
    if (this.draggingId) {
      if (moved && this.rayToPlane()) {
        const x = this.snap(this.point.x + this.dragOffset.x);
        const z = this.snap(this.point.z + this.dragOffset.z);
        this.onIntent({ type: 'move-decor', id: this.draggingId, x, z });
      }
      this.draggingId = null;
      this.field.hideGhost();
    } else if (this.activeKind && this.rayToPlane()) {
      this.onIntent({ type: 'place-decor', kind: this.activeKind, x: this.snap(this.point.x), z: this.snap(this.point.z) });
    }
    this.updateGhost();
  };

  private readonly onPointerCancel = () => {
    this.cancelDrag();
  };

  private cancelDrag(): void {
    if (this.activePointerId !== null && this.canvas.hasPointerCapture(this.activePointerId)) {
      this.canvas.releasePointerCapture(this.activePointerId);
    }
    this.activePointerId = null;
    this.draggingId = null;
    this.field.hideGhost();
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (
      !this.editing || event.defaultPrevented || event.repeat || this.activePointerId !== null ||
      !this.activeKind && !this.selectedId
    ) return;
    const target = event.target;
    if (target instanceof HTMLElement && (
      target.matches('input, textarea, select, button, [contenteditable="true"]') || target !== this.canvas
    )) return;
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      if (this.activeKind) {
        this.keyboardPoint.x = THREE.MathUtils.clamp(this.keyboardPoint.x + direction[0] * 0.2, -1, 1);
        this.keyboardPoint.y = THREE.MathUtils.clamp(this.keyboardPoint.y + direction[1] * 0.2, -1, 1);
        this.showKeyboardGhost();
      } else if (this.selectedId) {
        const selected = this.field.group.children.find((child) => child.userData.decorId === this.selectedId);
        if (selected) {
          const x = selected.position.x + direction[0] * 0.15;
          const z = selected.position.z + direction[1] * 0.15;
          this.onIntent({ type: 'move-decor', id: this.selectedId, x, z });
        }
      }
      return;
    }
    if (event.key === 'Enter' && this.activeKind) {
      event.preventDefault();
      this.placeKeyboardDecor();
    }
  };

  private showKeyboardGhost(): void {
    if (!this.activeKind || this.activePointerId !== null) return;
    const { x, z } = this.keyboardWorldPoint();
    const valid = this.placementIssue(this.activeKind, x, z) === null;
    this.field.showGhost(this.activeKind, x, z, 0, valid);
  }

  private placeKeyboardDecor(): void {
    if (!this.activeKind || this.activePointerId !== null) return;
    const { x, z } = this.keyboardWorldPoint();
    this.onIntent({ type: 'place-decor', kind: this.activeKind, x: this.snap(x), z: this.snap(z) });
  }

  private keyboardWorldPoint(): { x: number; z: number } {
    return {
      x: this.keyboardPoint.x * (this.tank.width - 1.4) / 2,
      z: this.keyboardPoint.y * (this.tank.depth - 1.2) / 2,
    };
  }

  private updateRay(event: PointerEvent): void {
    const bounds = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private rayToPlane(): boolean {
    return Boolean(this.raycaster.ray.intersectPlane(this.plane, this.point));
  }

  private pickDecor(): { id: string; x: number; z: number } | null {
    const hits = this.raycaster.intersectObjects(this.field.group.children, true);
    for (const hit of hits) {
      const id = this.field.decorIdFromObject(hit.object);
      if (!id) continue;
      const selected = this.field.group.children.find((child) => child.userData.decorId === id);
      if (selected) return { id, x: selected.position.x, z: selected.position.z };
    }
    if (!this.rayToPlane()) return null;
    let nearest: { id: string; x: number; z: number } | null = null;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (const child of this.field.group.children) {
      if (typeof child.userData.decorId !== 'string') continue;
      const definition = DECOR_DEFINITIONS[child.userData.decorKind as DecorKind];
      const radius = Math.max(definition.width, definition.depth) * 0.48;
      const distance = Math.hypot(child.position.x - this.point.x, child.position.z - this.point.z);
      if (distance <= radius && distance < nearestDistance) {
        nearestDistance = distance;
        nearest = { id: child.userData.decorId, x: child.position.x, z: child.position.z };
      }
    }
    return nearest;
  }

  private updateGhost(): void {
    if (!this.rayToPlane()) return;
    if (this.draggingId) {
      const selected = this.field.group.children.find((child) => child.userData.decorId === this.draggingId);
      const kind = selected?.userData.decorKind as DecorKind | undefined;
      if (!kind || !selected) return;
      const x = this.snap(this.point.x + this.dragOffset.x);
      const z = this.snap(this.point.z + this.dragOffset.z);
      const valid = this.placementIssue(kind, x, z, selected.rotation.y, this.draggingId) === null;
      this.field.showGhost(kind, x, z, selected.rotation.y, valid);
      return;
    }
    if (!this.activeKind) return;
    const x = this.snap(this.point.x);
    const z = this.snap(this.point.z);
    const valid = this.placementIssue(this.activeKind, x, z) === null;
    this.field.showGhost(this.activeKind, x, z, 0, valid);
  }
}
