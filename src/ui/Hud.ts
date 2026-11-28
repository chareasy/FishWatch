import { DECOR_DEFINITIONS, FISH_SPECIES, TANKS } from '../game/config';
import type { DecorKind, FishSpeciesId, TankId } from '../game/config';
import { growthProgressFor, growthStageFor } from '../game/GameState';
import type { GameIntent, GameSnapshot } from '../game/types';

interface GrowthRow {
  root: HTMLElement;
  name: HTMLSpanElement;
  stage: HTMLElement;
  value: HTMLElement;
  fill: HTMLElement;
}

interface ManagedFishRow {
  root: HTMLElement;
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
  private readonly decorTitle = this.getElement('#decor-title');
  private readonly decorToggle = this.getElement<HTMLButtonElement>('#decor-toggle');
  private readonly decorInstruction = this.getElement('#decor-instruction');
  private readonly decorSelect = this.getElement<HTMLSelectElement>('#decor-select');
  private readonly resetGameButton = this.getElement<HTMLButtonElement>('#reset-game');
  private readonly closeDecorButton = this.getElement<HTMLButtonElement>('#close-decor');
  private readonly rotateButton = this.getElement<HTMLButtonElement>('#rotate-decor');
  private readonly removeButton = this.getElement<HTMLButtonElement>('#remove-decor');
  private readonly decorTools = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-decor-kind]'));
  private readonly feedback = this.getElement('#feedback-toast');
  private readonly manageButton = this.getElement<HTMLButtonElement>('#manage-tank');
  private readonly managementDialog = this.getElement<HTMLDialogElement>('#management-dialog');
  private readonly closeManagementButton = this.getElement<HTMLButtonElement>('#close-management');
  private readonly tankOptions = this.getElement('#tank-options');
  private readonly fishOptions = this.getElement('#fish-options');
  private readonly currentFish = this.getElement('#current-fish');
  private readonly tankCapacity = this.getElement('#tank-capacity');
  private readonly managementFeedback = this.getElement('#management-feedback');
  private readonly growthList = this.getElement('#fish-growth-list');
  private readonly growthRows = new Map<string, GrowthRow>();
  private readonly managedFishRows = new Map<string, ManagedFishRow>();
  private readonly tankButtons = new Map<TankId, HTMLButtonElement>();
  private readonly fishButtons = new Map<FishSpeciesId, HTMLButtonElement>();
  private readonly uiRegions = [
    this.getElement('#game-header'),
    this.getElement('#status-panel'),
    this.getElement('#action-bar'),
    this.decorPanel,
  ];
  private uiHidden = false;
  private captureHidden = false;
  private decorOpen = false;
  private managementOpen = false;
  private selectedDecorId: string | null = null;
  private activeTool: DecorKind | null = null;
  private focusBeforeHidden: HTMLElement | null = null;
  private feedbackTimer = 0;
  private decorSignature = '';
  private growthSignature = '';
  private managedFishSignature = '';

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
    this.manageButton.addEventListener('click', this.onToggleManagement);
    this.closeManagementButton.addEventListener('click', this.onCloseManagement);
    this.managementDialog.addEventListener('close', this.onManagementDialogClose);
    this.managementDialog.addEventListener('click', this.onManagementBackdrop);
    this.tankOptions.addEventListener('click', this.onTankOption);
    this.fishOptions.addEventListener('click', this.onFishOption);
    this.currentFish.addEventListener('click', this.onRemoveFish);
    for (const button of this.decorTools) button.addEventListener('click', this.onDecorTool);
    this.createTankOptions();
    this.createFishOptions();
  }

  setReady(): void {
    this.app.dataset.ready = 'true';
  }

  update(snapshot: Readonly<GameSnapshot>): void {
    const quality = Math.round(snapshot.waterQuality);
    const tank = TANKS[snapshot.activeTankId];
    this.tankName.textContent = tank.name;
    this.decorTitle.textContent = `布置 ${tank.capacityLiters}L 水景`;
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

    this.syncGrowthRows(snapshot);
    this.syncManagement(snapshot);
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

  setManagementOpen(open: boolean): void {
    if (open === this.managementOpen) return;
    this.managementOpen = open;
    this.manageButton.setAttribute('aria-expanded', String(open));
    if (open) {
      this.managementFeedback.textContent = '';
      this.managementDialog.showModal();
      this.closeManagementButton.focus({ preventScroll: true });
    } else if (this.managementDialog.open) {
      this.managementDialog.close();
    }
  }

  showFeedback(message: string): void {
    this.managementFeedback.textContent = message;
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
    if (hidden && this.managementOpen) this.emit({ type: 'close-management' });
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
    if (hidden && this.managementOpen) this.emit({ type: 'close-management' });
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
    this.manageButton.removeEventListener('click', this.onToggleManagement);
    this.closeManagementButton.removeEventListener('click', this.onCloseManagement);
    this.managementDialog.removeEventListener('close', this.onManagementDialogClose);
    this.managementDialog.removeEventListener('click', this.onManagementBackdrop);
    this.tankOptions.removeEventListener('click', this.onTankOption);
    this.fishOptions.removeEventListener('click', this.onFishOption);
    this.currentFish.removeEventListener('click', this.onRemoveFish);
    for (const button of this.decorTools) button.removeEventListener('click', this.onDecorTool);
  }

  private createTankOptions(): void {
    for (const tank of Object.values(TANKS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tank-option';
      button.dataset.tankId = tank.id;
      button.setAttribute('aria-pressed', 'false');
      const capacity = document.createElement('strong');
      capacity.textContent = `${tank.capacityLiters}L`;
      const name = document.createElement('span');
      name.textContent = tank.name.replace(`${tank.capacityLiters}L `, '');
      const detail = document.createElement('small');
      detail.textContent = `最多 ${tank.maxFish} 条鱼`;
      button.append(capacity, name, detail);
      this.tankOptions.append(button);
      this.tankButtons.set(tank.id, button);
    }
  }

  private createFishOptions(): void {
    for (const species of Object.values(FISH_SPECIES)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'fish-option';
      button.dataset.speciesId = species.id;
      const swatch = document.createElement('span');
      swatch.className = 'fish-swatch';
      swatch.style.background = `linear-gradient(135deg, ${species.bodyColor}, ${species.accentColor})`;
      swatch.setAttribute('aria-hidden', 'true');
      const name = document.createElement('strong');
      name.textContent = species.name;
      const detail = document.createElement('small');
      detail.textContent = `约 ${Math.round(species.growthSeconds / 60)} 分钟成年`;
      const action = document.createElement('span');
      action.className = 'fish-option-action';
      action.textContent = '加入一条';
      button.append(swatch, name, detail, action);
      this.fishOptions.append(button);
      this.fishButtons.set(species.id, button);
    }
  }

  private syncGrowthRows(snapshot: Readonly<GameSnapshot>): void {
    const signature = snapshot.fish.map((fish) => `${fish.id}:${fish.speciesId}`).join('|');
    if (signature !== this.growthSignature) {
      this.growthSignature = signature;
      this.growthRows.clear();
      this.growthList.replaceChildren();
      if (snapshot.fish.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty-message';
        empty.textContent = '这口缸还没有鱼，点击上方缸体管理加入。';
        this.growthList.append(empty);
      }
      const speciesCounts = new Map<FishSpeciesId, number>();
      for (const fish of snapshot.fish) {
        const count = (speciesCounts.get(fish.speciesId) ?? 0) + 1;
        speciesCounts.set(fish.speciesId, count);
        const root = document.createElement('div');
        root.className = 'growth-row';
        const label = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = FISH_SPECIES[fish.speciesId].name;
        const stage = document.createElement('span');
        stage.className = 'growth-stage';
        label.append(name, stage);
        const value = document.createElement('span');
        value.className = 'growth-value';
        const track = document.createElement('div');
        track.className = 'growth-track';
        const fill = document.createElement('span');
        track.append(fill);
        root.append(label, value, track);
        this.growthList.append(root);
        this.growthRows.set(fish.id, { root, name, stage, value, fill });
      }
    }
    const speciesCounts = new Map<FishSpeciesId, number>();
    for (const fish of snapshot.fish) {
      const row = this.growthRows.get(fish.id);
      if (!row) continue;
      const count = (speciesCounts.get(fish.speciesId) ?? 0) + 1;
      speciesCounts.set(fish.speciesId, count);
      const progress = growthProgressFor(fish);
      row.name.textContent = count > 1 ? `${FISH_SPECIES[fish.speciesId].name} ${count}` : FISH_SPECIES[fish.speciesId].name;
      row.stage.textContent = growthStageFor(fish) === 'adult' ? '成鱼' : '幼鱼';
      row.value.textContent = `${Math.round(progress * 100)}%`;
      row.fill.style.transform = `scaleX(${progress})`;
    }
  }

  private syncManagement(snapshot: Readonly<GameSnapshot>): void {
    const tank = TANKS[snapshot.activeTankId];
    for (const [tankId, button] of this.tankButtons) {
      const active = tankId === snapshot.activeTankId;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', `${TANKS[tankId].name}，最多 ${TANKS[tankId].maxFish} 条鱼${active ? '，当前缸体' : ''}`);
    }
    const full = snapshot.fish.length >= tank.maxFish;
    this.tankCapacity.textContent = `${snapshot.fish.length} / ${tank.maxFish} 条`;
    for (const [speciesId, button] of this.fishButtons) {
      button.disabled = full;
      button.setAttribute('aria-label', full
        ? `${FISH_SPECIES[speciesId].name}，当前缸体已满`
        : `加入一条${FISH_SPECIES[speciesId].name}`);
      const action = button.querySelector<HTMLElement>('.fish-option-action');
      if (action) action.textContent = full ? '缸内已满' : '加入一条';
    }

    const signature = snapshot.fish.map((fish) => `${fish.id}:${fish.speciesId}`).join('|');
    if (signature !== this.managedFishSignature) {
      this.managedFishSignature = signature;
      this.managedFishRows.clear();
      this.currentFish.replaceChildren();
      if (snapshot.fish.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty-message';
        empty.textContent = '空缸很适合从头布置。从上方选择第一种鱼吧。';
        this.currentFish.append(empty);
      }
      const speciesCounts = new Map<FishSpeciesId, number>();
      for (const fish of snapshot.fish) {
        const count = (speciesCounts.get(fish.speciesId) ?? 0) + 1;
        speciesCounts.set(fish.speciesId, count);
        const root = document.createElement('div');
        root.className = 'managed-fish-row';
        const label = document.createElement('span');
        label.textContent = count > 1 ? `${FISH_SPECIES[fish.speciesId].name} ${count}` : FISH_SPECIES[fish.speciesId].name;
        const value = document.createElement('span');
        value.className = 'managed-fish-progress';
        const track = document.createElement('span');
        track.className = 'managed-fish-track';
        const fill = document.createElement('span');
        track.append(fill);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'remove-fish';
        remove.dataset.fishId = fish.id;
        remove.textContent = '移出';
        remove.setAttribute('aria-label', `移出${label.textContent}`);
        root.append(label, value, track, remove);
        this.currentFish.append(root);
        this.managedFishRows.set(fish.id, { root, value, fill });
      }
    }
    for (const fish of snapshot.fish) {
      const row = this.managedFishRows.get(fish.id);
      if (!row) continue;
      const progress = growthProgressFor(fish);
      row.value.textContent = growthStageFor(fish) === 'adult' ? '成鱼' : `${Math.round(progress * 100)}%`;
      row.fill.style.transform = `scaleX(${progress})`;
    }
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
  private readonly onToggleManagement = () => this.emit({ type: 'toggle-management' });
  private readonly onCloseManagement = () => this.emit({ type: 'close-management' });
  private readonly onManagementDialogClose = () => {
    if (this.managementOpen) this.emit({ type: 'close-management' });
  };
  private readonly onManagementBackdrop = (event: MouseEvent) => {
    if (event.target !== this.managementDialog) return;
    const bounds = this.managementDialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    ) {
      this.emit({ type: 'close-management' });
    }
  };
  private readonly onTankOption = (event: MouseEvent) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tank-id]');
    if (button) this.emit({ type: 'select-tank', tankId: button.dataset.tankId as TankId });
  };
  private readonly onFishOption = (event: MouseEvent) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-species-id]');
    if (button && !button.disabled) {
      this.emit({ type: 'add-fish', speciesId: button.dataset.speciesId as FishSpeciesId });
    }
  };
  private readonly onRemoveFish = (event: MouseEvent) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-fish-id]');
    if (button?.dataset.fishId) this.emit({ type: 'remove-fish', id: button.dataset.fishId });
  };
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
