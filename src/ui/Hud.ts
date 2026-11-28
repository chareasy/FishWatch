import { DECOR_DEFINITIONS, FISH_SPECIES, TANKS } from '../game/config';
import type { DecorKind } from '../game/config';
import { growthProgressFor, growthStageFor } from '../game/GameState';
import type { GameIntent, GameSnapshot } from '../game/types';

interface GrowthRow {
  stage: HTMLElement;
  value: HTMLElement;
  fill: HTMLElement;
}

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
  private readonly feedButton = this.getElement<HTMLButtonElement>('#feed-button');
  private readonly feedLabel = this.getElement('#feed-label');
  private readonly filterButton = this.getElement<HTMLButtonElement>('#maintain-filter');
  private readonly waterChangeButton = this.getElement<HTMLButtonElement>('#change-water');
  private readonly saveStatus = this.getElement('#save-status');
  private readonly decorPanel = this.getElement('#decor-panel');
  private readonly decorToggle = this.getElement<HTMLButtonElement>('#decor-toggle');
  private readonly decorInstruction = this.getElement('#decor-instruction');
  private readonly decorSelect = this.getElement<HTMLSelectElement>('#decor-select');
  private readonly resetGameButton = this.getElement<HTMLButtonElement>('#reset-game');
  private readonly closeDecorButton = this.getElement<HTMLButtonElement>('#close-decor');
  private readonly rotateButton = this.getElement<HTMLButtonElement>('#rotate-decor');
  private readonly removeButton = this.getElement<HTMLButtonElement>('#remove-decor');
  private readonly decorTools = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-decor-kind]'));
  private readonly feedback = this.getElement('#feedback-toast');
  private readonly growthRows: GrowthRow[];
  private readonly uiRegions = [
    this.getElement('#game-header'),
    this.getElement('#status-panel'),
    this.getElement('#action-bar'),
    this.decorPanel,
  ];
  private uiHidden = false;
  private captureHidden = false;
  private decorOpen = false;
  private selectedDecorId: string | null = null;
  private activeTool: DecorKind | null = null;
  private focusBeforeHidden: HTMLElement | null = null;
  private feedbackTimer = 0;
  private decorSignature = '';

  constructor(private readonly onIntent: (intent: GameIntent) => void) {
    this.getElement('#reset-camera').addEventListener('click', this.onResetCamera);
    this.pauseButton.addEventListener('click', this.onPause);
    this.cleanViewButton.addEventListener('click', this.onToggleUi);
    this.restoreButton.addEventListener('click', this.onToggleUi);
    this.feedButton.addEventListener('click', this.onFeed);
    this.filterButton.addEventListener('click', this.onMaintainFilter);
    this.waterChangeButton.addEventListener('click', this.onChangeWater);
    this.resetGameButton.addEventListener('click', this.onResetGame);
    this.decorToggle.addEventListener('click', this.onToggleDecor);
    this.closeDecorButton.addEventListener('click', this.onCloseDecor);
    this.decorSelect.addEventListener('change', this.onDecorSelect);
    this.rotateButton.addEventListener('click', this.onRotateDecor);
    this.removeButton.addEventListener('click', this.onRemoveDecor);
    for (const button of this.decorTools) button.addEventListener('click', this.onDecorTool);

    const growthList = this.getElement('#fish-growth-list');
    growthList.replaceChildren();
    this.growthRows = ['guppy', 'zebra-danio', 'neon-tetra'].map((speciesId) => {
      const row = document.createElement('div');
      row.className = 'growth-row';
      const label = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = FISH_SPECIES[speciesId as keyof typeof FISH_SPECIES].name;
      const stage = document.createElement('span');
      stage.className = 'growth-stage';
      const value = document.createElement('span');
      value.className = 'growth-value';
      label.append(name, stage);
      const track = document.createElement('div');
      track.className = 'growth-track';
      const fill = document.createElement('span');
      track.append(fill);
      row.append(label, value, track);
      growthList.append(row);
      return { stage, value, fill };
    });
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
    this.waterStatus.textContent = snapshot.paused
      ? '游动已暂停'
      : quality < 55
        ? '水质欠佳 · 成长暂停'
        : quality < 75
          ? '需要留意水质'
          : '状态稳定';
    this.pauseLabel.textContent = snapshot.paused ? '继续游动' : '暂停游动';
    this.pauseButton.setAttribute('aria-pressed', String(snapshot.paused));
    this.app.dataset.waterQuality = quality < 55 ? 'poor' : quality < 75 ? 'fair' : 'good';

    this.growthRows.forEach((row, index) => {
      const fish = snapshot.fish[index];
      if (!fish) return;
      const progress = growthProgressFor(fish);
      row.stage.textContent = growthStageFor(fish) === 'adult' ? '成鱼' : '幼鱼';
      row.value.textContent = `${Math.round(progress * 100)}%`;
      row.fill.style.transform = `scaleX(${progress})`;
    });

    this.syncDecorOptions(snapshot);
    this.updateCooldown(this.feedButton, this.feedLabel, '投喂', snapshot.feedCooldown);
    this.updateCooldown(this.filterButton, this.filterButton, '维护过滤', snapshot.filterCooldown);
    this.updateCooldown(this.waterChangeButton, this.waterChangeButton, '换水 25%', snapshot.waterChangeCooldown);
    this.saveStatus.textContent = snapshot.saveError
      ? '存档失败 · 存储不可用'
      : snapshot.lastSavedAt
        ? `已存档 · ${this.formatSaveTime(snapshot.lastSavedAt)}`
        : '自动存档已开启';
  }

  setDecorState(open: boolean, selectedId: string | null, tool: DecorKind | null): void {
    const wasOpen = this.decorOpen;
    this.decorOpen = open;
    this.app.classList.toggle('decor-open', open);
    this.selectedDecorId = selectedId;
    this.activeTool = tool;
    this.decorPanel.hidden = !open;
    this.decorToggle.setAttribute('aria-expanded', String(open));
    this.decorToggle.setAttribute('aria-pressed', String(open));
    this.rotateButton.disabled = !selectedId;
    this.removeButton.disabled = !selectedId;
    this.decorSelect.value = selectedId ?? '';
    for (const button of this.decorTools) {
      button.setAttribute('aria-pressed', String(button.dataset.decorKind === tool));
    }
    this.decorInstruction.textContent = tool
      ? `正在放置${DECOR_DEFINITIONS[tool].name}；点击缸底或按回车确认。`
      : selectedId
        ? '已选中素材：可拖动、旋转或移除；方向键可微调位置。'
        : '选择素材，再点击缸底放置。';
    if (open && !wasOpen) this.decorTools[0]?.focus({ preventScroll: true });
    if (!open && wasOpen) this.decorToggle.focus({ preventScroll: true });
  }

  showFeedback(message: string): void {
    window.clearTimeout(this.feedbackTimer);
    this.feedback.textContent = message;
    this.feedback.hidden = false;
    this.feedbackTimer = window.setTimeout(() => { this.feedback.hidden = true; }, 3200);
  }

  toggleUi(): void {
    this.setUiHidden(!this.uiHidden);
  }

  setUiHidden(hidden: boolean): void {
    if (hidden && !this.uiHidden && document.activeElement instanceof HTMLElement) {
      this.focusBeforeHidden = document.activeElement;
    }
    this.uiHidden = hidden;
    if (hidden && this.decorOpen) this.emit({ type: 'close-decor' });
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

  dispose(): void {
    window.clearTimeout(this.feedbackTimer);
    this.getElement('#reset-camera').removeEventListener('click', this.onResetCamera);
    this.pauseButton.removeEventListener('click', this.onPause);
    this.cleanViewButton.removeEventListener('click', this.onToggleUi);
    this.restoreButton.removeEventListener('click', this.onToggleUi);
    this.feedButton.removeEventListener('click', this.onFeed);
    this.filterButton.removeEventListener('click', this.onMaintainFilter);
    this.waterChangeButton.removeEventListener('click', this.onChangeWater);
    this.resetGameButton.removeEventListener('click', this.onResetGame);
    this.decorToggle.removeEventListener('click', this.onToggleDecor);
    this.closeDecorButton.removeEventListener('click', this.onCloseDecor);
    this.decorSelect.removeEventListener('change', this.onDecorSelect);
    this.rotateButton.removeEventListener('click', this.onRotateDecor);
    this.removeButton.removeEventListener('click', this.onRemoveDecor);
    for (const button of this.decorTools) button.removeEventListener('click', this.onDecorTool);
  }

  private applyUiInteractivity(): void {
    const disabled = this.uiHidden || this.captureHidden;
    for (const region of this.uiRegions) region.inert = disabled;
    this.restoreButton.inert = this.captureHidden;
    this.feedback.inert = disabled;
  }

  private updateCooldown(
    button: HTMLButtonElement,
    label: HTMLElement,
    text: string,
    cooldown: number,
  ): void {
    button.disabled = cooldown > 0;
    label.textContent = cooldown > 0 ? `${text} ${Math.ceil(cooldown)}s` : text;
  }

  private formatSaveTime(savedAt: number): string {
    const seconds = Math.max(0, Math.floor((Date.now() - savedAt) / 1000));
    if (seconds < 10) return '刚刚';
    if (seconds < 60) return `${seconds} 秒前`;
    return `${Math.floor(seconds / 60)} 分钟前`;
  }

  private syncDecorOptions(snapshot: Readonly<GameSnapshot>): void {
    const signature = snapshot.decor.map((decor) => decor.id).join('|');
    if (signature !== this.decorSignature) {
      this.decorSignature = signature;
      this.decorSelect.replaceChildren();
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '选择已有素材…';
      this.decorSelect.append(placeholder);
      snapshot.decor.forEach((decor, index) => {
        const option = document.createElement('option');
        option.value = decor.id;
        option.textContent = `${DECOR_DEFINITIONS[decor.kind].name} ${index + 1}`;
        this.decorSelect.append(option);
      });
    }
    this.decorSelect.value = this.selectedDecorId ?? '';
  }

  private readonly onResetCamera = () => this.emit({ type: 'reset-camera' });
  private readonly onPause = () => this.emit({ type: 'toggle-pause' });
  private readonly onToggleUi = () => this.emit({ type: 'toggle-ui' });
  private readonly onFeed = () => this.emit({ type: 'feed' });
  private readonly onMaintainFilter = () => this.emit({ type: 'maintain-filter' });
  private readonly onChangeWater = () => this.emit({ type: 'change-water' });
  private readonly onResetGame = () => this.emit({ type: 'reset-game' });
  private readonly onToggleDecor = () => this.emit({ type: 'toggle-decor' });
  private readonly onCloseDecor = () => this.emit({ type: 'close-decor' });
  private readonly onDecorSelect = () => {
    this.emit({ type: 'select-decor', id: this.decorSelect.value || null });
  };
  private readonly onRotateDecor = () => {
    if (this.selectedDecorId) this.emit({ type: 'rotate-decor', id: this.selectedDecorId });
  };
  private readonly onRemoveDecor = () => {
    if (this.selectedDecorId) this.emit({ type: 'remove-decor', id: this.selectedDecorId });
  };
  private readonly onDecorTool = (event: Event) => {
    const kind = (event.currentTarget as HTMLButtonElement).dataset.decorKind as DecorKind;
    this.emit({ type: 'select-decor-tool', kind: this.activeTool === kind ? null : kind });
  };

  private emit(intent: GameIntent): void {
    this.onIntent(intent);
  }

  private getElement<T extends HTMLElement = HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Missing element: ${selector}`);
    return element;
  }
}
