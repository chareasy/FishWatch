import { TANKS } from '../game/config';
import type { GameIntent, GameSnapshot } from '../game/types';

export class Hud {
  private readonly app = this.getElement('#app');
  private readonly tankName = this.getElement('#tank-name');
  private readonly waterValue = this.getElement('#water-value');
  private readonly qualityFill = this.getElement('#quality-fill');
  private readonly fishCount = this.getElement('#fish-count');
  private readonly waterStatus = this.getElement('#water-status');
  private readonly pauseButton = this.getElement<HTMLButtonElement>('#pause-button');
  private readonly pauseLabel = this.getElement('#pause-label');
  private readonly cleanViewButton = this.getElement<HTMLButtonElement>('#clean-view');
  private readonly restoreButton = this.getElement<HTMLButtonElement>('#restore-ui');
  private readonly uiRegions = [
    this.getElement('#game-header'),
    this.getElement('#status-panel'),
    this.getElement('#action-bar'),
  ];
  private uiHidden = false;
  private captureHidden = false;
  private focusBeforeHidden: HTMLElement | null = null;

  constructor(private readonly onIntent: (intent: GameIntent) => void) {
    this.getElement('#reset-camera').addEventListener('click', this.onResetCamera);
    this.pauseButton.addEventListener('click', this.onPause);
    this.cleanViewButton.addEventListener('click', this.onToggleUi);
    this.restoreButton.addEventListener('click', this.onToggleUi);
  }

  setReady(): void {
    this.app.dataset.ready = 'true';
  }

  update(snapshot: Readonly<GameSnapshot>): void {
    const quality = Math.round(snapshot.waterQuality);
    this.tankName.textContent = TANKS[snapshot.activeTankId].name;
    this.waterValue.textContent = `${quality}%`;
    this.qualityFill.style.transform = `scaleX(${snapshot.waterQuality / 100})`;
    this.fishCount.textContent = String(snapshot.fish.length);
    this.waterStatus.textContent = snapshot.paused ? '游动已暂停' : '状态稳定';
    this.pauseLabel.textContent = snapshot.paused ? '继续游动' : '暂停游动';
    this.pauseButton.setAttribute('aria-pressed', String(snapshot.paused));
  }

  toggleUi(): void {
    this.setUiHidden(!this.uiHidden);
  }

  setUiHidden(hidden: boolean): void {
    if (hidden && !this.uiHidden && document.activeElement instanceof HTMLElement) {
      this.focusBeforeHidden = document.activeElement;
    }
    this.uiHidden = hidden;
    this.app.classList.toggle('ui-hidden', hidden);
    this.restoreButton.hidden = !hidden;
    this.cleanViewButton.setAttribute('aria-pressed', String(hidden));
    this.applyUiInteractivity();
    if (hidden) {
      this.restoreButton.focus({ preventScroll: true });
    } else {
      (this.focusBeforeHidden ?? this.cleanViewButton).focus({ preventScroll: true });
      this.focusBeforeHidden = null;
    }
  }

  setCaptureHidden(hidden: boolean): void {
    this.captureHidden = hidden;
    this.app.classList.toggle('capture-hidden', hidden);
    this.applyUiInteractivity();
    if (hidden && document.activeElement instanceof HTMLElement && this.app.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  private applyUiInteractivity(): void {
    const disabled = this.uiHidden || this.captureHidden;
    for (const region of this.uiRegions) region.inert = disabled;
    this.restoreButton.inert = this.captureHidden;
  }

  dispose(): void {
    this.getElement('#reset-camera').removeEventListener('click', this.onResetCamera);
    this.pauseButton.removeEventListener('click', this.onPause);
    this.cleanViewButton.removeEventListener('click', this.onToggleUi);
    this.restoreButton.removeEventListener('click', this.onToggleUi);
  }

  private readonly onResetCamera = () => this.emit('reset-camera');
  private readonly onPause = () => this.emit('toggle-pause');
  private readonly onToggleUi = () => this.emit('toggle-ui');

  private emit(type: GameIntent['type']): void {
    this.onIntent({ type });
  }

  private getElement<T extends HTMLElement = HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Missing element: ${selector}`);
    return element;
  }
}
