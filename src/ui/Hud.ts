import { getQualityPreset } from '../assets/QualityPresets';
import type { QualityPresetId } from '../assets/QualityPresets';
import { AQUASCAPE_TEMPLATES, DECOR_DEFINITIONS, FISH_SPECIES, MAX_PHOTOS, STAGE_GOALS, SUBSTRATE_DEFINITIONS, TANKS, TANK_DECOR_LIMITS } from '../game/config';
import type { DecorKind, FishSpeciesId, SubstrateKind, TankId } from '../game/config';
import { GROWTH_STAGE_LABELS, goalProgress, growthProgressFor, growthStageFor } from '../game/GameState';
import { fishTrait } from '../game/Traits';
import { getDayNightState } from '../game/DayNightCycle';
import type { AmbiencePresetId, AudioPreferences } from '../game/Preferences';
import type { CollectionEvent, CollectionTab, GameIntent, GameSnapshot } from '../game/types';
import { Tutorial } from './Tutorial';

const AMBIENCE_DESCRIPTIONS: Record<AmbiencePresetId, string> = {
  cozy: '暖色主光与身后墙面光斑，适合长时间放松观看。',
  fresh: '更亮更清爽的日光，鱼群与底砂的通透度更高。',
  calm: '压低整体亮度并偏冷，适合夜间安静地看鱼。',
};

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

const FISH_BEHAVIOR_LABELS = {
  calm: '温和巡游',
  schooling: '喜欢群游',
  shy: '略为羞怯',
  bottom: '底栖活动',
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class Hud {
  private readonly app = this.getElement('#app');
  private readonly tankName = this.getElement('#tank-name');
  private readonly waterValue = this.getElement('#water-value');
  private readonly qualityFill = this.getElement('#quality-fill');
  private readonly fishCount = this.getElement('#fish-count');
  private readonly waterStatus = this.getElement('#water-status');
  private readonly dayPhase = this.getElement('#day-phase');
  private readonly dayClock = this.getElement('#day-clock');
  private readonly behaviorStatus = this.getElement('#behavior-status');
  private readonly pauseButton = this.getElement<HTMLButtonElement>('#pause-button');
  private readonly pauseLabel = this.getElement('#pause-label');
  private readonly muteButton = this.getElement<HTMLButtonElement>('#mute-button');
  private readonly muteLabel = this.getElement('#mute-label');
  private readonly soundOnIcon = this.getElement('#sound-on-icon');
  private readonly soundOffIcon = this.getElement('#sound-off-icon');
  private readonly lampButton = this.getElement<HTMLButtonElement>('#lamp-button');
  private readonly lampLabel = this.getElement('#lamp-label');
  private readonly lampOnIcon = this.getElement('#lamp-on-icon');
  private readonly lampOffIcon = this.getElement('#lamp-off-icon');
  private readonly settingsLampToggle = this.getElement<HTMLButtonElement>('#settings-lamp-toggle');
  private readonly lampBrightnessInput = this.getElement<HTMLInputElement>('#lamp-brightness');
  private readonly lampBrightnessOutput = this.getElement<HTMLOutputElement>('#lamp-brightness-value');
  private readonly settingsToggle = this.getElement<HTMLButtonElement>('#settings-toggle');
  private readonly settingsDialog = this.getElement<HTMLDialogElement>('#settings-dialog');
  private readonly closeSettingsButton = this.getElement<HTMLButtonElement>('#close-settings');
  private readonly settingsMuteButton = this.getElement<HTMLButtonElement>('#settings-mute');
  private readonly settingsMotionButton = this.getElement<HTMLButtonElement>('#settings-motion');
  private readonly qualityDescription = this.getElement('#quality-description');
  private readonly qualityButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.quality-option'));
  private readonly ambienceDescription = this.getElement('#ambience-description');
  private readonly ambienceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.ambience-option'));
  private readonly sceneBrightnessInput = this.getElement<HTMLInputElement>('#scene-brightness');
  private readonly sceneBrightnessOutput = this.getElement<HTMLOutputElement>('#scene-brightness-value');
  private readonly restartTutorialButton = this.getElement<HTMLButtonElement>('#restart-tutorial');
  private readonly volumeInputs = new Map<'master' | 'ambience' | 'music' | 'sfx', HTMLInputElement>();
  private readonly volumeOutputs = new Map<'master' | 'ambience' | 'music' | 'sfx', HTMLOutputElement>();
  private readonly emptyStateHint = this.getElement('#empty-state-hint');
  private readonly emptyStateTitle = this.getElement('#empty-state-title');
  private readonly emptyStateDescription = this.getElement('#empty-state-description');
  private readonly emptyStateAction = this.getElement<HTMLButtonElement>('#empty-state-action');
  private readonly tutorial = new Tutorial(
    () => this.emit({ type: 'complete-tutorial' }),
    () => this.emit({ type: 'close-tutorial' }),
  );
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
  private readonly decorToolsContainer = this.getElement('#decor-tools');
  private readonly decorTools: HTMLButtonElement[] = [];
  private readonly resetGameButton = this.getElement<HTMLButtonElement>('#reset-game');
  private readonly closeDecorButton = this.getElement<HTMLButtonElement>('#close-decor');
  private readonly rotateButton = this.getElement<HTMLButtonElement>('#rotate-decor');
  private readonly removeButton = this.getElement<HTMLButtonElement>('#remove-decor');
  private readonly undoButton = this.getElement<HTMLButtonElement>('#undo-decor');
  private readonly redoButton = this.getElement<HTMLButtonElement>('#redo-decor');
  private readonly substrateOptions = this.getElement('#substrate-options');
  private readonly capacityHint = this.getElement('#capacity-hint');
  private readonly templateOptions = this.getElement('#template-options');
  private readonly clearDecorButton = this.getElement<HTMLButtonElement>('#clear-decor');
  private readonly substrateButtons = new Map<SubstrateKind, HTMLButtonElement>();
  private readonly layoutSaveButtons: HTMLButtonElement[] = [];
  private readonly layoutLoadButtons: HTMLButtonElement[] = [];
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
  private readonly openCollectionButton = this.getElement<HTMLButtonElement>('#open-collection');
  private readonly photoModeButton = this.getElement<HTMLButtonElement>('#photo-mode');
  private readonly collectionDialog = this.getElement<HTMLDialogElement>('#collection-dialog');
  private readonly closeCollectionButton = this.getElement<HTMLButtonElement>('#close-collection');
  private readonly collectionSummary = this.getElement('#collection-summary');
  private readonly collectionFeedback = this.getElement('#collection-feedback');
  private readonly speciesGrid = this.getElement('#species-grid');
  private readonly eventList = this.getElement('#event-list');
  private readonly photoGrid = this.getElement('#photo-grid');
  private readonly goalsList = this.getElement('#goals-list');
  private readonly tanksGrid = this.getElement('#tanks-grid');
  private readonly observationsList = this.getElement('#observations-list');
  private readonly collectionTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-collection-tab]'));
  private readonly photoControls = this.getElement('#photo-controls');
  private readonly capturePhotoButton = this.getElement<HTMLButtonElement>('#capture-photo');
  private readonly cancelPhotoButton = this.getElement<HTMLButtonElement>('#cancel-photo');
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
  private collectionOpen = false;
  private photoMode = false;
  private selectedDecorId: string | null = null;
  private activeTool: DecorKind | null = null;
  private focusBeforeHidden: HTMLElement | null = null;
  private feedbackTimer = 0;
  private decorSignature = '';
  private growthSignature = '';
  private managedFishSignature = '';
  private speciesCollectionSignature: string | null = null;
  private eventCollectionSignature: string | null = null;
  private photoCollectionSignature: string | null = null;
  private goalsCollectionSignature: string | null = null;
  private tanksCollectionSignature: string | null = null;
  private observationsCollectionSignature: string | null = null;

  constructor(private readonly onIntent: (intent: GameIntent) => void) {
    this.getElement('#reset-camera').addEventListener('click', this.onResetCamera);
    this.muteButton.addEventListener('click', this.onToggleMute);
    this.lampButton.addEventListener('click', this.onToggleLamp);
    this.settingsLampToggle.addEventListener('click', this.onSettingsLampToggle);
    this.lampBrightnessInput.addEventListener('input', this.onLampBrightnessInput);
    this.lampBrightnessInput.addEventListener('change', this.onLampBrightnessChange);
    this.pauseButton.addEventListener('click', this.onPause);
    this.cleanViewButton.addEventListener('click', this.onToggleUi);
    this.restoreButton.addEventListener('click', this.onToggleUi);
    this.feedButton.addEventListener('click', this.onFeed);
    this.filterButton.addEventListener('click', this.onMaintainFilter);
    this.waterChangeButton.addEventListener('click', this.onChangeWater);
    this.resetGameButton.addEventListener('click', this.onResetGame);
    this.settingsToggle.addEventListener('click', this.onToggleSettings);
    this.closeSettingsButton.addEventListener('click', this.onCloseSettings);
    this.settingsDialog.addEventListener('close', this.onSettingsDialogClose);
    this.settingsDialog.addEventListener('click', this.onSettingsBackdrop);
    this.settingsMuteButton.addEventListener('click', this.onSettingsMute);
    this.settingsMotionButton.addEventListener('click', this.onSettingsMotion);
    for (const button of this.qualityButtons) button.addEventListener('click', this.onQualityOption);
    for (const button of this.ambienceButtons) button.addEventListener('click', this.onAmbienceOption);
    this.sceneBrightnessInput.addEventListener('input', this.onSceneBrightnessInput);
    this.sceneBrightnessInput.addEventListener('change', this.onSceneBrightnessChange);
    this.restartTutorialButton.addEventListener('click', this.onRestartTutorial);
    this.emptyStateAction.addEventListener('click', this.onEmptyStateAction);
    this.decorToggle.addEventListener('click', this.onToggleDecor);
    this.closeDecorButton.addEventListener('click', this.onCloseDecor);
    this.decorSelect.addEventListener('change', this.onDecorSelect);
    this.rotateButton.addEventListener('click', this.onRotateDecor);
    this.removeButton.addEventListener('click', this.onRemoveDecor);
    this.undoButton.addEventListener('click', this.onUndoDecor);
    this.redoButton.addEventListener('click', this.onRedoDecor);
    this.clearDecorButton.addEventListener('click', this.onClearDecor);
    this.manageButton.addEventListener('click', this.onToggleManagement);
    this.closeManagementButton.addEventListener('click', this.onCloseManagement);
    this.managementDialog.addEventListener('close', this.onManagementDialogClose);
    this.managementDialog.addEventListener('click', this.onManagementBackdrop);
    this.tankOptions.addEventListener('click', this.onTankOption);
    this.fishOptions.addEventListener('click', this.onFishOption);
    this.currentFish.addEventListener('click', this.onRemoveFish);
    this.openCollectionButton.addEventListener('click', this.onToggleCollection);
    this.photoModeButton.addEventListener('click', this.onTogglePhotoMode);
    this.closeCollectionButton.addEventListener('click', this.onCloseCollection);
    this.collectionDialog.addEventListener('close', this.onCollectionDialogClose);
    this.collectionDialog.addEventListener('click', this.onCollectionBackdrop);
    this.collectionTabs.forEach((button) => button.addEventListener('click', this.onCollectionTab));
    this.photoGrid.addEventListener('click', this.onPhotoAction);
    this.capturePhotoButton.addEventListener('click', this.onCapturePhoto);
    this.cancelPhotoButton.addEventListener('click', this.onClosePhotoMode);
    document.addEventListener('keydown', this.onCollectionKeydown);
    this.createTankOptions();
    this.createFishOptions();
    this.createDecorTools();
    this.createSubstrateOptions();
    this.createTemplateOptions();
    this.createLayoutButtons();
    this.createVolumeControls();
  }

  private createVolumeControls(): void {
    const groups: Array<'master' | 'ambience' | 'music' | 'sfx'> = ['master', 'ambience', 'music', 'sfx'];
    const ids: Record<'master' | 'ambience' | 'music' | 'sfx', string> = {
      master: 'volume-master',
      ambience: 'volume-ambience',
      music: 'volume-music',
      sfx: 'volume-sfx',
    };
    for (const group of groups) {
      const input = this.getElement<HTMLInputElement>(`#${ids[group]}`);
      const output = this.getElement<HTMLOutputElement>(`#${ids[group]}-value`);
      this.volumeInputs.set(group, input);
      this.volumeOutputs.set(group, output);
      input.addEventListener('input', () => this.onVolumeInput(group));
      input.addEventListener('change', () => this.onVolumeChange(group));
    }
  }

  private onVolumeInput(group: 'master' | 'ambience' | 'music' | 'sfx'): void {
    const input = this.volumeInputs.get(group);
    const output = this.volumeOutputs.get(group);
    if (!input || !output) return;
    output.textContent = `${input.value}%`;
  }

  private onVolumeChange(group: 'master' | 'ambience' | 'music' | 'sfx'): void {
    const input = this.volumeInputs.get(group);
    if (!input) return;
    const value = Number(input.value) / 100;
    this.emit({ type: 'set-volume', group, value });
  }

  setReady(): void {
    this.app.dataset.ready = 'true';
    this.getElement('#loading-state').hidden = true;
  }

  update(snapshot: Readonly<GameSnapshot>): void {
    const quality = Math.round(snapshot.waterQuality);
    const tank = TANKS[snapshot.activeTankId];
    const dayNight = getDayNightState(snapshot.elapsedSeconds);
    this.tankName.textContent = tank.name;
    this.decorTitle.textContent = `布置 ${tank.capacityLiters}L 水景`;
    this.waterValue.textContent = `${quality}%`;
    this.qualityFill.style.transform = `scaleX(${snapshot.waterQuality / 100})`;
    this.fishCount.textContent = String(snapshot.fish.length);
    this.dayPhase.textContent = dayNight.phaseLabel;
    this.dayClock.textContent = dayNight.clock;
    this.app.dataset.dayPhase = dayNight.phase;
    this.behaviorStatus.textContent = snapshot.paused
      ? '游动已暂停'
      : snapshot.food.length > 0
        ? snapshot.fish.length > 0 ? '摄食反应 · 鱼群聚集' : '水中有鱼粮'
        : '自然巡游与休息';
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
    this.syncCollection(snapshot);
    this.updateEmptyState(snapshot);
    this.updateCooldown(this.feedButton, this.feedLabel, '投喂', snapshot.feedCooldown);
    this.updateCooldown(this.filterButton, this.filterButton, '维护过滤', snapshot.filterCooldown);
    this.updateCooldown(this.waterChangeButton, this.waterChangeButton, '换水 25%', snapshot.waterChangeCooldown);
    this.saveStatus.textContent = snapshot.saveError
      ? '存档失败 · 存储不可用'
      : snapshot.lastSavedAt
        ? `已存档 · ${this.formatSaveTime(snapshot.lastSavedAt)}`
        : '自动存档已开启';
    this.updateSubstrate(snapshot.substrate);
    this.updateCapacityHint(snapshot);
  }

  private updateSubstrate(substrate: SubstrateKind): void {
    for (const [kind, button] of this.substrateButtons) {
      button.setAttribute('aria-pressed', String(kind === substrate));
    }
  }

  private updateCapacityHint(snapshot: Readonly<GameSnapshot>): void {
    const tank = TANKS[snapshot.activeTankId];
    const decorLimit = TANK_DECOR_LIMITS[snapshot.activeTankId];
    const decorCount = snapshot.decor.length;
    const fishCount = snapshot.fish.length;
    const fishLimit = tank.maxFish;
    this.capacityHint.textContent = `造景 ${decorCount}/${decorLimit} · 鱼儿 ${fishCount}/${fishLimit}`;
  }

  setMuted(muted: boolean): void {
    const label = muted ? '取消静音' : '静音';
    this.muteLabel.textContent = label;
    this.muteButton.setAttribute('aria-label', label);
    this.muteButton.setAttribute('aria-pressed', String(muted));
    this.soundOnIcon.toggleAttribute('hidden', muted);
    this.soundOffIcon.toggleAttribute('hidden', !muted);
    this.settingsMuteButton.setAttribute('aria-pressed', String(muted));
    this.settingsMuteButton.textContent = muted ? '取消静音' : '静音';
  }

  setLampOn(on: boolean): void {
    const label = on ? '关灯' : '开灯';
    this.lampLabel.textContent = '灯光';
    this.lampButton.setAttribute('aria-label', label);
    this.lampButton.setAttribute('aria-pressed', String(on));
    this.lampOnIcon.toggleAttribute('hidden', !on);
    this.lampOffIcon.toggleAttribute('hidden', on);
    this.settingsLampToggle.setAttribute('aria-pressed', String(on));
    this.settingsLampToggle.textContent = on ? '关灯' : '开灯';
  }

  setLampBrightness(brightness: number): void {
    const percent = Math.round(brightness * 100);
    this.lampBrightnessInput.value = String(percent);
    this.lampBrightnessOutput.textContent = `${percent}%`;
  }

  setSettingsOpen(open: boolean): void {
    if (open) this.settingsDialog.showModal();
    else if (this.settingsDialog.open) this.settingsDialog.close();
  }

  closeSettings(): void {
    if (this.settingsDialog.open) this.settingsDialog.close();
  }

  setTutorialOpen(open: boolean): void {
    const overlay = document.querySelector<HTMLElement>('#tutorial-overlay');
    if (!overlay) return;
    overlay.hidden = !open;
    document.body.classList.toggle('tutorial-open', open);
    if (open) this.tutorial.start();
    else this.tutorial.close();
  }

  updateSettings(
    audio: AudioPreferences,
    lamp?: { on: boolean; brightness: number },
    graphics?: { quality: QualityPresetId; reducedMotion: boolean },
    scene?: { brightness: number; ambience: AmbiencePresetId },
  ): void {
    for (const [group, input] of this.volumeInputs) {
      const value = Math.round(audio[group] * 100);
      input.value = String(value);
      const output = this.volumeOutputs.get(group);
      if (output) output.textContent = `${value}%`;
    }
    this.setMuted(audio.muted);
    if (lamp) {
      this.setLampOn(lamp.on);
      this.setLampBrightness(lamp.brightness);
    }
    if (graphics) {
      for (const button of this.qualityButtons) {
        button.setAttribute('aria-pressed', String(button.dataset.quality === graphics.quality));
      }
      const preset = getQualityPreset(graphics.quality);
      this.qualityDescription.textContent = `${preset.description} · ${preset.target}`;
      this.settingsMotionButton.setAttribute('aria-pressed', String(graphics.reducedMotion));
      this.settingsMotionButton.textContent = `减少动态：${graphics.reducedMotion ? '开' : '关'}`;
    }
    if (scene) {
      const percent = Math.round(scene.brightness * 100);
      this.sceneBrightnessInput.value = String(percent);
      this.sceneBrightnessOutput.textContent = `${percent}%`;
      for (const button of this.ambienceButtons) {
        button.setAttribute('aria-pressed', String(button.dataset.ambience === scene.ambience));
      }
      this.ambienceDescription.textContent = AMBIENCE_DESCRIPTIONS[scene.ambience];
    }
  }

  private updateEmptyState(snapshot: Readonly<GameSnapshot>): void {
    if (snapshot.fish.length === 0) {
      this.emptyStateTitle.textContent = '这口缸还没有鱼';
      this.emptyStateDescription.textContent = '选择喜欢的鱼种，慢慢观察它们成长。';
      this.stateHintAction = 'manage';
      this.emptyStateAction.textContent = '选择鱼种';
      this.emptyStateHint.hidden = false;
    } else if (snapshot.decor.length === 0) {
      this.emptyStateTitle.textContent = '水景还很空';
      this.emptyStateDescription.textContent = '放几块溪石或种下水草，让鱼儿有地方探索。';
      this.stateHintAction = 'decor';
      this.emptyStateAction.textContent = '布置水景';
      this.emptyStateHint.hidden = false;
    } else {
      this.emptyStateHint.hidden = true;
    }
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
    this.undoButton.disabled = false;
    this.redoButton.disabled = false;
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

  setCollectionOpen(open: boolean): void {
    if (open === this.collectionOpen) return;
    this.collectionOpen = open;
    this.openCollectionButton.setAttribute('aria-expanded', String(open));
    if (open) {
      this.collectionFeedback.textContent = '';
      this.collectionDialog.showModal();
      this.closeCollectionButton.focus({ preventScroll: true });
    } else if (this.collectionDialog.open) {
      this.collectionDialog.close();
    }
  }

  setCollectionTab(tab: CollectionTab): void {
    for (const button of this.collectionTabs) {
      const active = button.dataset.collectionTab === tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      const panel = document.getElementById(`${button.dataset.collectionTab}-panel`);
      if (panel) panel.hidden = !active;
    }
  }

  setPhotoMode(open: boolean): void {
    if (open === this.photoMode) return;
    this.photoMode = open;
    this.app.classList.toggle('photo-mode', open);
    this.photoControls.hidden = !open;
    this.photoModeButton.setAttribute('aria-pressed', String(open));
    this.applyUiInteractivity();
    if (open) {
      this.capturePhotoButton.focus({ preventScroll: true });
    } else if (this.photoControls.contains(document.activeElement)) {
      this.photoModeButton.focus({ preventScroll: true });
    }
  }

  setCapturing(capturing: boolean): void {
    this.capturePhotoButton.disabled = capturing;
    this.capturePhotoButton.textContent = capturing ? '正在拍摄…' : '拍摄并收藏';
    this.capturePhotoButton.setAttribute('aria-busy', String(capturing));
  }

  showFeedback(message: string): void {
    this.managementFeedback.textContent = message;
    this.collectionFeedback.textContent = message;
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
    if (hidden && this.collectionOpen) this.emit({ type: 'close-collection' });
    if (hidden && this.photoMode) this.emit({ type: 'close-photo-mode' });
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
    if (hidden && this.collectionOpen) this.emit({ type: 'close-collection' });
    if (hidden && this.photoMode) this.emit({ type: 'close-photo-mode' });
    this.app.classList.toggle('capture-hidden', hidden);
    this.applyUiInteractivity();
    if (hidden && document.activeElement instanceof HTMLElement && this.app.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  dispose(): void {
    window.clearTimeout(this.feedbackTimer);
    this.getElement('#reset-camera').removeEventListener('click', this.onResetCamera);
    this.lampButton.removeEventListener('click', this.onToggleLamp);
    this.settingsLampToggle.removeEventListener('click', this.onSettingsLampToggle);
    this.lampBrightnessInput.removeEventListener('input', this.onLampBrightnessInput);
    this.lampBrightnessInput.removeEventListener('change', this.onLampBrightnessChange);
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
    this.undoButton.removeEventListener('click', this.onUndoDecor);
    this.redoButton.removeEventListener('click', this.onRedoDecor);
    this.clearDecorButton.removeEventListener('click', this.onClearDecor);
    this.manageButton.removeEventListener('click', this.onToggleManagement);
    this.closeManagementButton.removeEventListener('click', this.onCloseManagement);
    this.managementDialog.removeEventListener('close', this.onManagementDialogClose);
    this.managementDialog.removeEventListener('click', this.onManagementBackdrop);
    this.tankOptions.removeEventListener('click', this.onTankOption);
    this.fishOptions.removeEventListener('click', this.onFishOption);
    this.currentFish.removeEventListener('click', this.onRemoveFish);
    this.openCollectionButton.removeEventListener('click', this.onToggleCollection);
    this.photoModeButton.removeEventListener('click', this.onTogglePhotoMode);
    this.closeCollectionButton.removeEventListener('click', this.onCloseCollection);
    this.collectionDialog.removeEventListener('close', this.onCollectionDialogClose);
    this.collectionDialog.removeEventListener('click', this.onCollectionBackdrop);
    this.collectionTabs.forEach((button) => button.removeEventListener('click', this.onCollectionTab));
    this.photoGrid.removeEventListener('click', this.onPhotoAction);
    this.capturePhotoButton.removeEventListener('click', this.onCapturePhoto);
    this.cancelPhotoButton.removeEventListener('click', this.onClosePhotoMode);
    document.removeEventListener('keydown', this.onCollectionKeydown);
    this.settingsToggle.removeEventListener('click', this.onToggleSettings);
    this.closeSettingsButton.removeEventListener('click', this.onCloseSettings);
    this.settingsDialog.removeEventListener('close', this.onSettingsDialogClose);
    this.settingsDialog.removeEventListener('click', this.onSettingsBackdrop);
    this.settingsMuteButton.removeEventListener('click', this.onSettingsMute);
    this.settingsMotionButton.removeEventListener('click', this.onSettingsMotion);
    for (const button of this.qualityButtons) button.removeEventListener('click', this.onQualityOption);
    for (const button of this.ambienceButtons) button.removeEventListener('click', this.onAmbienceOption);
    this.sceneBrightnessInput.removeEventListener('input', this.onSceneBrightnessInput);
    this.sceneBrightnessInput.removeEventListener('change', this.onSceneBrightnessChange);
    this.restartTutorialButton.removeEventListener('click', this.onRestartTutorial);
    this.emptyStateAction.removeEventListener('click', this.onEmptyStateAction);
    this.tutorial.dispose();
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
      detail.textContent = `${FISH_BEHAVIOR_LABELS[species.behavior]} · 约 ${Math.round(species.growthSeconds / 60)} 分钟成年`;
      const action = document.createElement('span');
      action.className = 'fish-option-action';
      action.textContent = '加入一条';
      button.append(swatch, name, detail, action);
      this.fishOptions.append(button);
      this.fishButtons.set(species.id, button);
    }
  }

  private createDecorTools(): void {
    for (const [kind, definition] of Object.entries(DECOR_DEFINITIONS) as Array<[DecorKind, typeof DECOR_DEFINITIONS[DecorKind]]>) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'decor-tool';
      button.dataset.decorKind = kind;
      button.textContent = definition.name;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', this.onDecorTool);
      this.decorTools.push(button);
      this.decorToolsContainer.append(button);
    }
  }

  private createSubstrateOptions(): void {
    for (const [kind, definition] of Object.entries(SUBSTRATE_DEFINITIONS) as Array<[SubstrateKind, typeof SUBSTRATE_DEFINITIONS[SubstrateKind]]>) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'substrate-option';
      button.dataset.substrateKind = kind;
      button.textContent = definition.name;
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => this.onIntent({ type: 'set-substrate', kind }));
      this.substrateButtons.set(kind, button);
      this.substrateOptions.append(button);
    }
  }

  private createTemplateOptions(): void {
    for (const template of AQUASCAPE_TEMPLATES) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'template-option';
      button.dataset.templateId = template.id;
      const name = document.createElement('strong');
      name.textContent = template.name;
      const description = document.createElement('small');
      description.textContent = template.description;
      button.append(name, description);
      button.addEventListener('click', () => this.onIntent({ type: 'apply-template', templateId: template.id }));
      this.templateOptions.append(button);
    }
  }

  private createLayoutButtons(): void {
    for (let slot = 0; slot < 3; slot += 1) {
      const saveButton = document.getElementById(`save-layout-${slot}`) as HTMLButtonElement;
      const loadButton = document.getElementById(`load-layout-${slot}`) as HTMLButtonElement;
      if (saveButton) {
        saveButton.addEventListener('click', () => this.onIntent({ type: 'save-layout', slot }));
        this.layoutSaveButtons.push(saveButton);
      }
      if (loadButton) {
        loadButton.addEventListener('click', () => this.onIntent({ type: 'load-layout', slot }));
        this.layoutLoadButtons.push(loadButton);
      }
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
      for (const fish of snapshot.fish) {
        const root = document.createElement('div');
        root.className = 'growth-row';
        const label = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = fish.name;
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
    for (const fish of snapshot.fish) {
      const row = this.growthRows.get(fish.id);
      if (!row) continue;
      const progress = growthProgressFor(fish);
      row.stage.textContent = GROWTH_STAGE_LABELS[growthStageFor(fish)];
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
      for (const fish of snapshot.fish) {
        const root = document.createElement('div');
        root.className = 'managed-fish-row';
        const label = document.createElement('span');
        label.textContent = fish.name;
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
      row.value.textContent = GROWTH_STAGE_LABELS[growthStageFor(fish)];
      row.fill.style.transform = `scaleX(${progress})`;
    }
  }

  private syncCollection(snapshot: Readonly<GameSnapshot>): void {
    const collection = snapshot.collection;
    this.collectionSummary.textContent = `已发现 ${collection.discoveredSpecies.length} / ${Object.keys(FISH_SPECIES).length} 种鱼 · ${collection.records.length} 条个体记录 · ${collection.achievements?.length ?? 0} / ${STAGE_GOALS.length} 个目标 · ${collection.photos.length} / ${MAX_PHOTOS} 张照片`;
    const speciesSignature = [
      collection.discoveredSpecies.join(','),
      collection.records.map((record) => `${record.id}:${record.highestStage}:${Math.floor(record.ageSeconds / 10)}:${Math.round(record.health / 2)}:${Math.round(record.comfort / 2)}:${record.removed}`).join(','),
      collection.unlockedDecor.join(','),
    ].join('|');
    if (speciesSignature !== this.speciesCollectionSignature) {
      this.speciesCollectionSignature = speciesSignature;
      this.renderSpeciesCollection(snapshot);
    }
    const eventSignature = collection.events.map((event) => event.id).join(',');
    if (eventSignature !== this.eventCollectionSignature) {
      this.eventCollectionSignature = eventSignature;
      this.renderEventCollection(snapshot);
    }
    const photoSignature = collection.photos.map((photo) => photo.id).join(',');
    if (photoSignature !== this.photoCollectionSignature) {
      this.photoCollectionSignature = photoSignature;
      this.renderPhotoCollection(snapshot);
    }
    const goalsSignature = [
      collection.achievements?.join(',') ?? '',
      Object.values(collection.stats ?? {}).join(':'),
    ].join('|');
    if (goalsSignature !== this.goalsCollectionSignature) {
      this.goalsCollectionSignature = goalsSignature;
      this.renderGoalsCollection(snapshot);
    }
    const tanksSignature = [
      collection.records.map((record) => `${record.tankId}:${record.speciesId}:${record.highestStage}`).join(','),
      collection.photos.map((photo) => `${photo.tankId}:${photo.id}`).join(','),
    ].join('|');
    if (tanksSignature !== this.tanksCollectionSignature) {
      this.tanksCollectionSignature = tanksSignature;
      this.renderTanksCollection(snapshot);
    }
    const observationsSignature = (collection.observations ?? []).map((observation) => observation.id).join(',');
    if (observationsSignature !== this.observationsCollectionSignature) {
      this.observationsCollectionSignature = observationsSignature;
      this.renderObservationsCollection(snapshot);
    }
  }

  private renderSpeciesCollection(snapshot: Readonly<GameSnapshot>): void {
    const collection = snapshot.collection;
    this.speciesGrid.replaceChildren();
    for (const species of Object.values(FISH_SPECIES)) {
      const discovered = collection.discoveredSpecies.includes(species.id);
      const records = collection.records.filter((record) => record.speciesId === species.id);
      const card = element('article', `species-card${discovered ? '' : ' undiscovered'}`);
      card.dataset.speciesId = species.id;
      const swatch = element('span', 'fish-swatch');
      swatch.style.background = `linear-gradient(135deg, ${species.bodyColor}, ${species.accentColor})`;
      swatch.setAttribute('aria-hidden', 'true');
      const heading = element('div', 'species-heading');
      heading.append(element('strong', '', species.name), element('span', 'species-badge', discovered ? '已发现' : '未发现'));
      const description = element('p', 'species-description', discovered ? species.description : '在任意缸中加入这种鱼，即可开始记录它的成长。');
      const detail = element('small', 'species-detail', `${FISH_BEHAVIOR_LABELS[species.behavior]} · 约 ${Math.round(species.growthSeconds / 60)} 分钟成年`);
      const recordList = element('div', 'species-records');
      if (records.length === 0) {
        recordList.append(element('p', 'empty-message', '尚无个体记录'));
      } else {
        for (const record of records.slice(-6)) {
          const row = element('div', 'species-record');
          row.append(
            element('strong', '', record.name),
            element('span', '', GROWTH_STAGE_LABELS[record.highestStage]),
            element('small', '', `${fishTrait(record.speciesId, record.id).title} · ${fishTrait(record.speciesId, record.id).detail}`),
            element('small', '', `年龄 ${this.formatDuration(record.ageSeconds)} · 健康 ${Math.round(record.health)} · 舒适 ${Math.round(record.comfort)}${record.removed ? ' · 已移出' : ''}`),
          );
          recordList.append(row);
        }
      }
      card.append(swatch, heading, description, detail, recordList);
      this.speciesGrid.append(card);
    }
  }

  private renderGoalsCollection(snapshot: Readonly<GameSnapshot>): void {
    const collection = snapshot.collection;
    const achievements = new Set(collection.achievements ?? []);
    this.goalsList.replaceChildren();
    for (const goal of STAGE_GOALS) {
      const progress = goalProgress(goal, snapshot);
      const card = element('article', `goal-card${achievements.has(goal.id) ? ' complete' : ''}`);
      const heading = element('div', 'goal-heading');
      heading.append(element('strong', '', goal.title), element('span', 'goal-badge', achievements.has(goal.id) ? '已完成' : '进行中'));
      const description = element('p', 'goal-description', goal.description);
      const progressRow = element('div', 'goal-progress-row');
      const track = element('div', 'goal-progress-track');
      const fill = element('span', 'goal-progress-fill');
      track.append(fill);
      fill.style.transform = `scaleX(${progress.target === 0 ? 1 : progress.current / progress.target})`;
      const value = element('span', 'goal-progress-value', `${progress.current} / ${progress.target}`);
      progressRow.append(track, value);
      const reward = element('small', 'goal-reward', `奖励：${goal.reward}`);
      card.append(heading, description, progressRow, reward);
      this.goalsList.append(card);
    }
  }

  private renderTanksCollection(snapshot: Readonly<GameSnapshot>): void {
    const collection = snapshot.collection;
    this.tanksGrid.replaceChildren();
    for (const tank of Object.values(TANKS)) {
      const records = collection.records.filter((record) => record.tankId === tank.id);
      const photos = collection.photos.filter((photo) => photo.tankId === tank.id);
      const card = element('article', 'tank-showcase-card');
      card.append(
        element('strong', '', tank.name),
        element('span', 'tank-showcase-capacity', `${tank.capacityLiters}L · 最多 ${tank.maxFish} 条鱼`),
        element('div', 'tank-showcase-stats', `鱼儿 ${records.filter((record) => !record.removed).length} / ${tank.maxFish} · 造景 ${snapshot.activeTankId === tank.id ? snapshot.decor.length : 0} · 照片 ${photos.length}`),
        element('small', 'tank-showcase-progress', `个体记录 ${records.length} · 成鱼 ${records.filter((record) => record.highestStage === 'adult').length}`),
      );
      this.tanksGrid.append(card);
    }
    const summary = element('article', 'tank-showcase-card tank-showcase-summary');
    summary.append(
      element('strong', '', '长期收藏进度'),
      element('span', 'tank-showcase-capacity', `${collection.discoveredSpecies.length} / ${Object.keys(FISH_SPECIES).length} 种鱼 · ${collection.achievements?.length ?? 0} / ${STAGE_GOALS.length} 个目标`),
      element('div', 'tank-showcase-stats', `照片 ${collection.photos.length} / ${MAX_PHOTOS} · 解锁装饰 ${collection.unlockedDecor.length} / ${Object.keys(DECOR_DEFINITIONS).length}`),
      element('small', 'tank-showcase-progress', `成长事件 ${collection.events.length} · 观察记录 ${collection.observations?.length ?? 0}`),
    );
    this.tanksGrid.append(summary);
  }

  private renderObservationsCollection(snapshot: Readonly<GameSnapshot>): void {
    const collection = snapshot.collection;
    const observations = [...(collection.observations ?? [])].reverse();
    this.observationsList.replaceChildren();
    if (observations.length === 0) {
      this.observationsList.append(element('p', 'empty-message', '还没有观察记录。鱼儿成长、休息或达成目标后，这里会留下记录。'));
      return;
    }
    for (const observation of observations) {
      const row = element('article', 'observation-row');
      const copy = element('div', 'observation-copy');
      copy.append(element('strong', '', observation.text), element('time', '', this.formatEventTime(observation.createdAt)));
      row.append(element('span', 'observation-marker', '•'), copy);
      this.observationsList.append(row);
    }
  }

  private renderEventCollection(snapshot: Readonly<GameSnapshot>): void {
    this.eventList.replaceChildren();
    const events = [...snapshot.collection.events].reverse();
    if (events.length === 0) {
      this.eventList.append(element('p', 'empty-message', '还没有成长事件。养大第一条鱼后，这里会记录每一次阶段变化。'));
      return;
    }
    for (const event of events) {
      const description = this.describeEvent(event);
      const row = element('article', `event-row event-${event.type}`);
      const copy = element('div', 'event-copy');
      copy.append(element('strong', '', description.title), element('span', '', description.detail));
      row.append(
        element('span', 'event-marker', event.type === 'unlock' ? '◆' : event.type === 'growth' ? '↑' : '•'),
        copy,
        element('time', '', this.formatEventTime(event.createdAt)),
      );
      row.querySelector('time')?.setAttribute('datetime', new Date(event.createdAt).toISOString());
      this.eventList.append(row);
    }
  }

  private renderPhotoCollection(snapshot: Readonly<GameSnapshot>): void {
    const focusedPhotoId = document.activeElement instanceof HTMLButtonElement
      ? document.activeElement.dataset.removePhoto
      : null;
    this.photoGrid.replaceChildren();
    const photos = [...snapshot.collection.photos].reverse();
    if (photos.length === 0) {
      const empty = element('div', 'collection-empty');
      empty.append(
        element('strong', '', '把喜欢的水景留在这里'),
        element('p', '', '进入拍照模式暂停游动，拖动视角构图后拍摄。照片只保存在当前浏览器。'),
      );
      const button = element('button', 'care-button', '进入拍照模式');
      button.type = 'button';
      button.dataset.enterPhoto = 'true';
      empty.append(button);
      this.photoGrid.append(empty);
      return;
    }
    for (const photo of photos) {
      const figure = element('figure', 'photo-card');
      const image = document.createElement('img');
      image.src = photo.image;
      image.alt = `${TANKS[photo.tankId].name}水景照片，${photo.fishCount} 条鱼`;
      image.width = 960;
      image.height = 540;
      image.loading = 'lazy';
      image.decoding = 'async';
      const caption = element('figcaption', '',
        `${photo.name} · ${TANKS[photo.tankId].name} · ${photo.fishCount} 条鱼 · 水质 ${Math.round(photo.waterQuality)}%`,
      );
      const remove = element('button', 'photo-remove', '移除');
      remove.type = 'button';
      remove.dataset.removePhoto = photo.id;
      remove.setAttribute('aria-label', `移除${photo.name}`);
      figure.append(image, caption, remove);
      this.photoGrid.append(figure);
    }
    if (focusedPhotoId) {
      this.photoGrid.querySelector<HTMLButtonElement>(`[data-remove-photo="${focusedPhotoId}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  private describeEvent(event: CollectionEvent): { title: string; detail: string } {
    const tank = TANKS[event.tankId].name;
    if (event.type === 'unlock' && event.decorKind) {
      return { title: `解锁装饰 · ${DECOR_DEFINITIONS[event.decorKind].name}`, detail: `${tank} · ${DECOR_DEFINITIONS[event.decorKind].unlockHint}` };
    }
    if (event.type === 'achievement' && event.goalId) {
      const goal = STAGE_GOALS.find((item) => item.id === event.goalId);
      return { title: `达成目标 · ${goal?.title ?? '新目标'}`, detail: `${tank} · 奖励 ${goal?.reward ?? '新装饰'}` };
    }
    const species = event.speciesId ? FISH_SPECIES[event.speciesId].name : '鱼儿';
    if (event.type === 'growth' && event.stage) {
      return { title: `${species} · 进入${GROWTH_STAGE_LABELS[event.stage]}阶段`, detail: tank };
    }
    return { title: `发现鱼种 · ${species}`, detail: tank };
  }

  private formatDuration(seconds: number): string {
    if (seconds < 60) return `${Math.floor(seconds)} 秒`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`;
    return `${Math.floor(seconds / 3600)} 小时`;
  }

  private formatEventTime(timestamp: number): string {
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).format(timestamp);
  }

  private applyUiInteractivity(): void {
    const disabled = this.uiHidden || this.captureHidden || this.photoMode;
    for (const region of this.uiRegions) region.inert = disabled;
    this.restoreButton.inert = this.captureHidden || this.photoMode;
    this.photoControls.inert = this.captureHidden;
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
    for (const button of this.decorTools) {
      const kind = button.dataset.decorKind as DecorKind;
      const unlocked = snapshot.collection.unlockedDecor.includes(kind);
      button.disabled = !unlocked;
      button.classList.toggle('locked', !unlocked);
      button.title = unlocked ? DECOR_DEFINITIONS[kind].name : DECOR_DEFINITIONS[kind].unlockHint;
      button.setAttribute('aria-label', unlocked
        ? `放置${DECOR_DEFINITIONS[kind].name}`
        : `${DECOR_DEFINITIONS[kind].name}，未解锁：${DECOR_DEFINITIONS[kind].unlockHint}`);
    }
    this.decorSelect.value = this.selectedDecorId ?? '';
  }

  private readonly onResetCamera = () => this.emit({ type: 'reset-camera' });
  private readonly onToggleMute = () => this.emit({ type: 'toggle-mute' });
  private readonly onToggleLamp = () => this.emit({ type: 'toggle-lamp' });
  private readonly onSettingsLampToggle = () => this.emit({ type: 'toggle-lamp' });
  private readonly onLampBrightnessInput = () => {
    const value = Number(this.lampBrightnessInput.value) / 100;
    this.lampBrightnessOutput.textContent = `${Math.round(value * 100)}%`;
  };
  private readonly onLampBrightnessChange = () => {
    const value = Number(this.lampBrightnessInput.value) / 100;
    this.emit({ type: 'set-lamp-brightness', value });
  };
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
  private readonly onUndoDecor = () => this.emit({ type: 'undo-decor' });
  private readonly onRedoDecor = () => this.emit({ type: 'redo-decor' });
  private readonly onClearDecor = () => this.emit({ type: 'clear-decor' });
  private readonly onToggleSettings = () => this.emit({ type: 'toggle-settings' });
  private readonly onCloseSettings = () => this.emit({ type: 'close-settings' });
  private readonly onSettingsMute = () => this.emit({ type: 'toggle-mute' });
  private readonly onSettingsMotion = () => {
    const enabled = this.settingsMotionButton.getAttribute('aria-pressed') !== 'true';
    this.emit({ type: 'set-reduced-motion', enabled });
  };
  private readonly onQualityOption = (event: Event) => {
    const quality = (event.currentTarget as HTMLElement).dataset.quality as QualityPresetId | undefined;
    if (quality) this.emit({ type: 'set-quality', quality });
  };
  private readonly onAmbienceOption = (event: Event) => {
    const ambience = (event.currentTarget as HTMLElement).dataset.ambience as AmbiencePresetId | undefined;
    if (ambience) this.emit({ type: 'set-ambience', ambience });
  };
  private readonly onSceneBrightnessInput = (event: Event) => {
    const value = Number((event.currentTarget as HTMLInputElement).value) / 100;
    this.sceneBrightnessOutput.textContent = `${Math.round(value * 100)}%`;
    this.emit({ type: 'set-scene-brightness', value });
  };
  private readonly onSceneBrightnessChange = (event: Event) => {
    const value = Number((event.currentTarget as HTMLInputElement).value) / 100;
    this.emit({ type: 'set-scene-brightness', value });
  };
  private readonly onRestartTutorial = () => {
    this.emit({ type: 'start-tutorial' });
    this.closeSettings();
  };
  private readonly onEmptyStateAction = () => {
    if (this.stateHintAction === 'manage') this.emit({ type: 'toggle-management' });
    else if (this.stateHintAction === 'decor') this.emit({ type: 'toggle-decor' });
  };
  private readonly onSettingsDialogClose = () => this.emit({ type: 'close-settings' });
  private readonly onSettingsBackdrop = (event: MouseEvent) => {
    if (event.target !== this.settingsDialog) return;
    const bounds = this.settingsDialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    ) {
      this.emit({ type: 'close-settings' });
    }
  };
  private stateHintAction: 'manage' | 'decor' = 'manage';
  private readonly onToggleCollection = () => this.emit({ type: 'toggle-collection' });
  private readonly onCloseCollection = () => this.emit({ type: 'close-collection' });
  private readonly onCollectionDialogClose = () => {
    if (this.collectionOpen) this.emit({ type: 'close-collection' });
  };
  private readonly onCollectionBackdrop = (event: MouseEvent) => {
    if (event.target !== this.collectionDialog) return;
    const bounds = this.collectionDialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom
    ) {
      this.emit({ type: 'close-collection' });
    }
  };
  private readonly onCollectionTab = (event: MouseEvent) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-collection-tab]');
    if (button?.dataset.collectionTab) {
      this.emit({ type: 'set-collection-tab', tab: button.dataset.collectionTab as CollectionTab });
    }
  };
  private readonly onCollectionKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (this.collectionOpen) {
        event.preventDefault();
        this.emit({ type: 'close-collection' });
      } else if (this.photoMode) {
        event.preventDefault();
        this.emit({ type: 'close-photo-mode' });
      }
      return;
    }
    const activeTab = document.activeElement instanceof HTMLElement
      ? document.activeElement.closest<HTMLButtonElement>('[data-collection-tab]')
      : null;
    if (!activeTab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const current = this.collectionTabs.indexOf(activeTab);
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? this.collectionTabs.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + this.collectionTabs.length) % this.collectionTabs.length;
    const button = this.collectionTabs[next];
    button?.focus();
    if (button?.dataset.collectionTab) {
      this.emit({ type: 'set-collection-tab', tab: button.dataset.collectionTab as CollectionTab });
    }
  };
  private readonly onTogglePhotoMode = () => this.emit({ type: 'toggle-photo-mode' });
  private readonly onClosePhotoMode = () => this.emit({ type: 'close-photo-mode' });
  private readonly onCapturePhoto = () => {
    if (!this.capturePhotoButton.disabled) this.emit({ type: 'capture-photo' });
  };
  private readonly onPhotoAction = (event: MouseEvent) => {
    const target = event.target instanceof HTMLElement ? event.target : null;
    const enter = target?.closest<HTMLButtonElement>('[data-enter-photo]');
    if (enter) {
      this.emit({ type: 'close-collection' });
      this.emit({ type: 'toggle-photo-mode' });
      return;
    }
    const remove = target?.closest<HTMLButtonElement>('[data-remove-photo]');
    if (remove?.dataset.removePhoto) {
      this.emit({ type: 'remove-photo', id: remove.dataset.removePhoto });
      requestAnimationFrame(() => {
        this.photoGrid.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
      });
    }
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
