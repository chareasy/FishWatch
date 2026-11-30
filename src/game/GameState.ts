import { ALL_DECOR_KINDS, AQUASCAPE_TEMPLATES, DECOR_DEFINITIONS, FISH_SPECIES, INITIAL_DECOR, INITIAL_DECOR_KINDS, INITIAL_SPECIES, INITIAL_SUBSTRATE, MAX_PHOTO_IMAGE_LENGTH, MAX_PHOTOS, STAGE_GOALS, TANKS, TANK_DECOR_LIMITS } from './config';
import type { DecorKind, FishSpeciesId, StageGoalDefinition, SubstrateKind, TankDefinition, TankId } from './config';
import type {
  ActionResult,
  AquariumPhoto,
  CareStats,
  CollectionEvent,
  CollectionState,
  DecorPlacementState,
  FishState,
  FoodPelletState,
  GameSnapshot,
  GrowthStage,
  ObservationRecord,
  SavedLayout,
  SaveData,
  TankSaveData,
} from './types';

const MAX_FOOD = 24;
const MAX_RECORDS = 120;
const MAX_EVENTS = 80;
const MAX_HISTORY = 30;
const FOOD_LIFETIME = 45;
const OFFLINE_CAP_SECONDS = 30 * 60;
const OFFLINE_RATE = 0.35;
const OFFLINE_STEP_SECONDS = 1;
const TANK_IDS = Object.keys(TANKS) as TankId[];
const STAGES: GrowthStage[] = ['juvenile', 'subadult', 'adult'];

export interface DecorHistoryEntry {
  action: 'add' | 'move' | 'rotate' | 'remove' | 'substrate' | 'layout';
  decor?: DecorPlacementState;
  previous?: DecorPlacementState;
  previousSubstrate?: SubstrateKind;
  nextSubstrate?: SubstrateKind;
  previousDecor?: DecorPlacementState[];
}

export const GROWTH_STAGE_LABELS: Record<GrowthStage, string> = {
  juvenile: '幼鱼',
  subadult: '亚成鱼',
  adult: '成鱼',
};

interface MutableGameSnapshot extends GameSnapshot {
  fish: FishState[];
  food: FoodPelletState[];
  decor: DecorPlacementState[];
  substrate: SubstrateKind;
  history: DecorHistoryEntry[];
  historyIndex: number;
}

function createInitialCollection(): CollectionState {
  return {
    discoveredSpecies: [],
    records: [],
    events: [],
    unlockedDecor: [...INITIAL_DECOR_KINDS],
    photos: [],
    stats: { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 },
    achievements: [],
    observations: [],
  };
}

function cloneObservations(observations: ObservationRecord[]): ObservationRecord[] {
  return observations.map((observation) => ({ ...observation }));
}

function cloneCollection(collection: CollectionState): CollectionState {
  return {
    discoveredSpecies: [...collection.discoveredSpecies],
    records: collection.records.map((record) => ({ ...record })),
    events: collection.events.map((event) => ({ ...event })),
    unlockedDecor: [...collection.unlockedDecor],
    photos: collection.photos.map((photo) => ({ ...photo })),
    stats: collection.stats ? { ...collection.stats } : { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 },
    achievements: [...(collection.achievements ?? [])],
    observations: cloneObservations(collection.observations ?? []),
  };
}

export function growthStageFor(fish: FishState): GrowthStage {
  const progress = growthProgressFor(fish);
  if (progress >= 1 - 1e-9) return 'adult';
  if (progress >= 0.35 - 1e-9) return 'subadult';
  return 'juvenile';
}

export function growthProgressFor(fish: FishState): number {
  return Math.min(1, fish.growthSeconds / FISH_SPECIES[fish.speciesId].growthSeconds);
}

export function growthScaleFor(fish: FishState): number {
  const species = FISH_SPECIES[fish.speciesId];
  return species.adultScale * (0.62 + 0.38 * Math.pow(growthProgressFor(fish), 0.65));
}

export function goalProgress(goal: StageGoalDefinition, snapshot: Readonly<GameSnapshot>): { current: number; target: number } {
  const collection = snapshot.collection;
  const stats = collection.stats ?? { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 };
  const current = {
    fish: collection.records.filter((record) => !record.removed).length,
    fed: stats.fed,
    filters: stats.filters,
    waterChanges: stats.waterChanges,
    decorPlaced: stats.decorPlaced,
    adults: collection.records.filter((record) => record.highestStage === 'adult').length,
    photos: collection.photos.length,
    species: collection.discoveredSpecies.length,
  }[goal.metric];
  return { current: Math.min(current, goal.target), target: goal.target };
}

function createInitialSnapshot(tankId: TankId, collection: CollectionState): MutableGameSnapshot {
  const isStarterTank = tankId === 'standard-30';
  return {
    activeTankId: tankId,
    fish: isStarterTank ? INITIAL_SPECIES.map((speciesId, index) => ({
      id: `fish-${index + 1}`,
      speciesId,
      name: FISH_SPECIES[speciesId].name,
      ageSeconds: 0,
      growthSeconds: 0,
      health: 100,
      comfort: 100,
      hunger: 28,
      highestStage: 'juvenile',
    })) : [],
    food: [],
    decor: isStarterTank ? INITIAL_DECOR.map((decor) => ({ ...decor })) : [],
    substrate: INITIAL_SUBSTRATE,
    history: [],
    historyIndex: 0,
    collection,
    waterQuality: 100,
    elapsedSeconds: 0,
    paused: false,
    feedCooldown: 0,
    filterCooldown: 0,
    waterChangeCooldown: 0,
    lastSavedAt: null,
    saveError: false,
    offlineSeconds: 0,
  };
}

function nextIdAfterRestore(tank: TankSaveData): number {
  const numericIds = [...tank.fish, ...tank.food, ...tank.decor]
    .map((item) => Number(item.id.match(/(\d+)$/)?.[1] ?? 0))
    .filter(Number.isFinite);
  return Math.max(1000, ...numericIds) + 1;
}

export class GameState {
  private tanks: Record<TankId, MutableGameSnapshot>;
  private nextIds: Record<TankId, number>;
  private activeTankId: TankId = 'standard-30';
  private collection = createInitialCollection();
  private nextPhotoId = 1;
  private nextObservationId = 1;
  private nextEventId = 1;
  private nextFishId = 4;
  private savedLayouts: Record<TankId, Array<SavedLayout | null>> = {
    'nano-20': [null, null, null],
    'standard-30': [null, null, null],
    'gallery-60': [null, null, null],
  };

  constructor(save?: SaveData | null) {
    this.tanks = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, createInitialSnapshot(tankId, this.collection)]),
    ) as Record<TankId, MutableGameSnapshot>;
    this.nextIds = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, tankId === 'standard-30' ? 4 : 1]),
    ) as Record<TankId, number>;
    if (save) this.restore(save);
    else this.initializeCollection();
  }

  get snapshot(): MutableGameSnapshot {
    return this.tanks[this.activeTankId];
  }

  getSnapshot(): Readonly<GameSnapshot> {
    return this.snapshot;
  }

  get activeTank(): TankDefinition {
    return TANKS[this.activeTankId];
  }

  selectTank(tankId: TankId): boolean {
    if (tankId === this.activeTankId) return false;
    this.activeTankId = tankId;
    return true;
  }

  advance(deltaSeconds: number): void {
    this.advanceTank(this.snapshot, deltaSeconds);
  }

  updateFood(deltaSeconds: number): void {
    this.updateTankFood(this.snapshot, deltaSeconds);
  }

  feed(rng: () => number): ActionResult {
    if (this.snapshot.feedCooldown > 0) return { ok: false, reason: 'cooldown' };
    if (this.snapshot.food.length >= MAX_FOOD) return { ok: false, reason: 'capacity' };
    this.snapshot.feedCooldown = 5;
    for (let index = 0; index < 5 && this.snapshot.food.length < MAX_FOOD; index += 1) {
      this.snapshot.food.push({
        id: `food-${this.nextIds[this.activeTankId]++}`,
        x: (rng() - 0.5) * 1.8,
        y: this.activeTank.height - 0.5 - rng() * 0.12,
        z: (rng() - 0.5) * 1.1,
        lifeSeconds: FOOD_LIFETIME,
        maxLifeSeconds: FOOD_LIFETIME,
      });
    }
    this.ensureStats().fed += 1;
    this.updateAchievements();
    return { ok: true };
  }

  consumeFood(pelletId: string, fishId: string): boolean {
    const pelletIndex = this.snapshot.food.findIndex((pellet) => pellet.id === pelletId);
    const fish = this.snapshot.fish.find((candidate) => candidate.id === fishId);
    if (pelletIndex < 0 || !fish) return false;
    this.snapshot.food.splice(pelletIndex, 1);
    fish.hunger = Math.max(0, fish.hunger - 24);
    fish.comfort = Math.min(100, fish.comfort + 1.5);
    return true;
  }

  addFish(speciesId: FishSpeciesId): ActionResult {
    if (this.snapshot.fish.length >= this.activeTank.maxFish) {
      return { ok: false, reason: 'capacity' };
    }
    const sameSpeciesRecords = this.collection.records.filter((record) => record.speciesId === speciesId).length;
    const fish: FishState = {
      id: `fish-${this.nextFishId++}`,
      speciesId,
      name: `${FISH_SPECIES[speciesId].name} ${sameSpeciesRecords + 1}`,
      ageSeconds: 0,
      growthSeconds: 0,
      health: 100,
      comfort: 100,
      hunger: 28,
      highestStage: 'juvenile',
    };
    this.snapshot.fish.push(fish);
    this.registerFish(fish, this.snapshot, true);
    this.checkUnlocks(this.snapshot);
    this.updateAchievements();
    this.addObservation(`加入一条${FISH_SPECIES[speciesId].name}。`, fish.id, speciesId);
    return { ok: true };
  }

  removeFish(id: string): ActionResult {
    const index = this.snapshot.fish.findIndex((fish) => fish.id === id);
    if (index < 0) return { ok: false, reason: 'not-found' };
    const [fish] = this.snapshot.fish.splice(index, 1);
    const record = this.collection.records.find((candidate) => candidate.id === fish.id);
    if (record) {
      record.removed = true;
      record.health = fish.health;
      record.comfort = fish.comfort;
      record.highestStage = fish.highestStage;
      record.ageSeconds = fish.ageSeconds;
      record.growthSeconds = fish.growthSeconds;
    }
    return { ok: true };
  }

  maintainFilter(): ActionResult {
    if (this.snapshot.filterCooldown > 0) return { ok: false, reason: 'cooldown' };
    this.snapshot.filterCooldown = 45;
    this.snapshot.waterQuality = Math.min(100, this.snapshot.waterQuality + 8);
    this.ensureStats().filters += 1;
    this.updateAchievements();
    return { ok: true };
  }

  changeWater(): ActionResult {
    if (this.snapshot.waterChangeCooldown > 0) return { ok: false, reason: 'cooldown' };
    this.snapshot.waterChangeCooldown = 75;
    this.snapshot.waterQuality = Math.min(100, this.snapshot.waterQuality + 25);
    for (const fish of this.snapshot.fish) fish.comfort = Math.min(100, fish.comfort + 6);
    this.ensureStats().waterChanges += 1;
    this.updateAchievements();
    return { ok: true };
  }

  addDecor(kind: DecorKind, x: number, z: number, rotation = 0): ActionResult {
    if (!this.collection.unlockedDecor.includes(kind)) return { ok: false, reason: 'locked' };
    const tankLimit = TANK_DECOR_LIMITS[this.activeTankId];
    if (this.snapshot.decor.length >= tankLimit) return { ok: false, reason: 'capacity' };
    const validation = this.validatePlacement(this.snapshot, x, z, rotation, kind);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    const decor: DecorPlacementState = {
      id: `decor-${this.nextIds[this.activeTankId]++}`,
      kind,
      x,
      z,
      rotation,
    };
    this.snapshot.decor.push(decor);
    this.recordHistory({ action: 'add', decor: { ...decor } });
    this.ensureStats().decorPlaced += 1;
    this.updateAchievements();
    return { ok: true };
  }

  moveDecor(id: string, x: number, z: number): ActionResult {
    const decor = this.snapshot.decor.find((candidate) => candidate.id === id);
    if (!decor) return { ok: false, reason: 'not-found' };
    const validation = this.validatePlacement(this.snapshot, x, z, decor.rotation, decor.kind, id);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    const previous = { ...decor };
    decor.x = x;
    decor.z = z;
    this.recordHistory({ action: 'move', decor: { ...decor }, previous });
    return { ok: true };
  }

  rotateDecor(id: string): ActionResult {
    const decor = this.snapshot.decor.find((candidate) => candidate.id === id);
    if (!decor) return { ok: false, reason: 'not-found' };
    const rotation = decor.rotation + Math.PI / 4;
    const validation = this.validatePlacement(this.snapshot, decor.x, decor.z, rotation, decor.kind, id);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    const previous = { ...decor };
    decor.rotation = rotation;
    this.recordHistory({ action: 'rotate', decor: { ...decor }, previous });
    return { ok: true };
  }

  removeDecor(id: string): ActionResult {
    const index = this.snapshot.decor.findIndex((decor) => decor.id === id);
    if (index < 0) return { ok: false, reason: 'not-found' };
    const [removed] = this.snapshot.decor.splice(index, 1);
    this.recordHistory({ action: 'remove', decor: { ...removed } });
    return { ok: true };
  }

  setSubstrate(kind: SubstrateKind): ActionResult {
    const previousSubstrate = this.snapshot.substrate;
    this.snapshot.substrate = kind;
    this.recordHistory({ action: 'substrate', previousSubstrate, nextSubstrate: kind });
    return { ok: true };
  }

  undo(): ActionResult {
    if (this.snapshot.historyIndex <= 0) return { ok: false, reason: 'not-found' };
    this.snapshot.historyIndex -= 1;
    const entry = this.snapshot.history[this.snapshot.historyIndex];
    if (entry.action === 'add' && entry.decor) {
      const index = this.snapshot.decor.findIndex((d) => d.id === entry.decor!.id);
      if (index >= 0) this.snapshot.decor.splice(index, 1);
    } else if (entry.action === 'remove' && entry.decor) {
      this.snapshot.decor.push({ ...entry.decor });
    } else if (entry.action === 'move' && entry.decor && entry.previous) {
      const decor = this.snapshot.decor.find((d) => d.id === entry.decor!.id);
      if (decor) { decor.x = entry.previous.x; decor.z = entry.previous.z; }
    } else if (entry.action === 'rotate' && entry.decor && entry.previous) {
      const decor = this.snapshot.decor.find((d) => d.id === entry.decor!.id);
      if (decor) decor.rotation = entry.previous.rotation;
    } else if (entry.action === 'substrate' && entry.previousSubstrate) {
      this.snapshot.substrate = entry.previousSubstrate;
    } else if (entry.action === 'layout' && entry.previousDecor) {
      this.snapshot.decor = entry.previousDecor.map((d) => ({ ...d }));
      if (entry.previousSubstrate !== undefined) this.snapshot.substrate = entry.previousSubstrate;
    }
    return { ok: true };
  }

  redo(): ActionResult {
    if (this.snapshot.historyIndex >= this.snapshot.history.length) return { ok: false, reason: 'not-found' };
    const entry = this.snapshot.history[this.snapshot.historyIndex];
    this.snapshot.historyIndex += 1;
    if (entry.action === 'add' && entry.decor) {
      this.snapshot.decor.push({ ...entry.decor });
    } else if (entry.action === 'remove' && entry.decor) {
      const index = this.snapshot.decor.findIndex((d) => d.id === entry.decor!.id);
      if (index >= 0) this.snapshot.decor.splice(index, 1);
    } else if (entry.action === 'move' && entry.decor && entry.previous) {
      const decor = this.snapshot.decor.find((d) => d.id === entry.decor!.id);
      if (decor) { decor.x = entry.decor.x; decor.z = entry.decor.z; }
    } else if (entry.action === 'rotate' && entry.decor && entry.previous) {
      const decor = this.snapshot.decor.find((d) => d.id === entry.decor!.id);
      if (decor) decor.rotation = entry.decor.rotation;
    } else if (entry.action === 'substrate' && entry.nextSubstrate) {
      this.snapshot.substrate = entry.nextSubstrate;
    } else if (entry.action === 'layout' && entry.previousDecor) {
      const before = this.snapshot.decor;
      const beforeSubstrate = this.snapshot.substrate;
      this.snapshot.decor = entry.previousDecor.map((d) => ({ ...d }));
      if (entry.previousSubstrate !== undefined) this.snapshot.substrate = entry.previousSubstrate;
      const after = this.snapshot.decor;
      const afterSubstrate = this.snapshot.substrate;
      this.snapshot.decor = before;
      this.snapshot.substrate = beforeSubstrate;
      this.recordHistory({ action: 'layout', previousDecor: after, previousSubstrate: afterSubstrate });
      this.snapshot.decor = after;
      this.snapshot.substrate = afterSubstrate;
    }
    return { ok: true };
  }

  private recordHistory(entry: DecorHistoryEntry): void {
    this.snapshot.history = this.snapshot.history.slice(0, this.snapshot.historyIndex);
    this.snapshot.history.push(entry);
    if (this.snapshot.history.length > MAX_HISTORY) {
      this.snapshot.history.shift();
    }
    this.snapshot.historyIndex = this.snapshot.history.length;
  }

  applyTemplate(templateId: string): ActionResult {
    const template = AQUASCAPE_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return { ok: false, reason: 'not-found' };
    const tankLimit = TANK_DECOR_LIMITS[this.activeTankId];
    if (template.decor.length > tankLimit) return { ok: false, reason: 'capacity' };
    const previousDecor = this.snapshot.decor.map((d) => ({ ...d }));
    const previousSubstrate = this.snapshot.substrate;
    this.snapshot.decor = [];
    for (const item of template.decor) {
      const validation = this.validatePlacement(this.snapshot, item.x, item.z, item.rotation, item.kind);
      if (!validation.ok) continue;
      this.snapshot.decor.push({
        id: `decor-${this.nextIds[this.activeTankId]++}`,
        ...item,
      });
    }
    this.snapshot.substrate = template.substrate;
    this.recordHistory({ action: 'layout', previousDecor, previousSubstrate });
    return { ok: true };
  }

  saveLayout(slot: number): ActionResult {
    if (slot < 0 || slot >= 3) return { ok: false, reason: 'not-found' };
    this.savedLayouts[this.activeTankId][slot] = {
      decor: this.snapshot.decor.map((d) => ({ ...d })),
      substrate: this.snapshot.substrate,
    };
    return { ok: true };
  }

  loadLayout(slot: number): ActionResult {
    if (slot < 0 || slot >= 3) return { ok: false, reason: 'not-found' };
    const layout = this.savedLayouts[this.activeTankId][slot];
    if (!layout) return { ok: false, reason: 'not-found' };
    const tankLimit = TANK_DECOR_LIMITS[this.activeTankId];
    if (layout.decor.length > tankLimit) return { ok: false, reason: 'capacity' };
    const previousDecor = this.snapshot.decor.map((d) => ({ ...d }));
    const previousSubstrate = this.snapshot.substrate;
    this.snapshot.decor = layout.decor.map((d) => ({ ...d }));
    this.snapshot.substrate = layout.substrate;
    this.recordHistory({ action: 'layout', previousDecor, previousSubstrate });
    return { ok: true };
  }

  clearDecor(): ActionResult {
    const previousDecor = this.snapshot.decor.map((d) => ({ ...d }));
    this.snapshot.decor = [];
    this.recordHistory({ action: 'layout', previousDecor });
    return { ok: true };
  }

  getSavedLayouts(): Readonly<Record<TankId, Array<SavedLayout | null>>> {
    return this.savedLayouts;
  }

  placementIssue(
    kind: DecorKind,
    x: number,
    z: number,
    rotation = 0,
    excludedId?: string,
  ): NonNullable<ActionResult['reason']> | null {
    if (!excludedId && !this.collection.unlockedDecor.includes(kind)) return 'locked';
    const validation = this.validatePlacement(this.snapshot, x, z, rotation, kind, excludedId);
    return validation.ok ? null : validation.reason;
  }

  isDecorUnlocked(kind: DecorKind): boolean {
    return this.collection.unlockedDecor.includes(kind);
  }

  addPhoto(
    image: string,
    metadata: Pick<AquariumPhoto, 'tankId' | 'waterQuality' | 'fishCount'> = {
      tankId: this.activeTankId,
      waterQuality: this.snapshot.waterQuality,
      fishCount: this.snapshot.fish.length,
    },
  ): AquariumPhoto | null {
    if (!image.startsWith('data:image/jpeg;base64,') || image.length > MAX_PHOTO_IMAGE_LENGTH) return null;
    const id = `photo-${this.nextPhotoId++}`;
    const photo: AquariumPhoto = {
      id,
      name: `水景 ${id.split('-').at(-1)?.padStart(2, '0')}`,
      image,
      createdAt: Date.now(),
      ...metadata,
    };
    this.collection.photos.push(photo);
    if (this.collection.photos.length > MAX_PHOTOS) this.collection.photos.shift();
    this.ensureStats().photosTaken += 1;
    this.updateAchievements();
    return photo;
  }

  removePhoto(id: string): boolean {
    const index = this.collection.photos.findIndex((photo) => photo.id === id);
    if (index < 0) return false;
    this.collection.photos.splice(index, 1);
    return true;
  }

  setWaterQuality(quality: number): void {
    this.snapshot.waterQuality = Math.max(0, Math.min(100, quality));
  }

  setPaused(paused: boolean): void {
    this.snapshot.paused = paused;
  }

  reset(): void {
    this.collection = createInitialCollection();
    this.nextPhotoId = 1;
    this.nextObservationId = 1;
    this.nextEventId = 1;
    this.nextFishId = 4;
    this.tanks = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, createInitialSnapshot(tankId, this.collection)]),
    ) as Record<TankId, MutableGameSnapshot>;
    this.nextIds = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, tankId === 'standard-30' ? 4 : 1]),
    ) as Record<TankId, number>;
    this.activeTankId = 'standard-30';
    this.initializeCollection();
  }

  togglePaused(): void {
    this.snapshot.paused = !this.snapshot.paused;
  }

  applyOfflineProgress(seconds: number): void {
    if (seconds <= 0) return;
    for (const tankId of TANK_IDS) {
      const snapshot = this.tanks[tankId];
      const wasPaused = snapshot.paused;
      snapshot.paused = false;
      snapshot.offlineSeconds = Math.min(OFFLINE_CAP_SECONDS, seconds);
      const simulatedSeconds = snapshot.offlineSeconds * OFFLINE_RATE;
      let remaining = simulatedSeconds;
      while (remaining > 0) {
        const step = Math.min(OFFLINE_STEP_SECONDS, remaining);
        this.advanceTank(snapshot, step);
        this.updateTankFood(snapshot, step);
        remaining -= step;
      }
      snapshot.paused = wasPaused;
    }
  }

  serialize(savedAt: number): SaveData {
    return {
      version: 3,
      savedAt,
      activeTankId: this.activeTankId,
      tanks: Object.fromEntries(TANK_IDS.map((tankId) => {
        const snapshot = this.tanks[tankId];
        return [tankId, {
          fish: snapshot.fish.map((fish) => ({ ...fish })),
          food: snapshot.food.map((pellet) => ({ ...pellet })),
          decor: snapshot.decor.map((decor) => ({ ...decor })),
          substrate: snapshot.substrate,
          waterQuality: snapshot.waterQuality,
          elapsedSeconds: snapshot.elapsedSeconds,
          feedCooldown: snapshot.feedCooldown,
          filterCooldown: snapshot.filterCooldown,
          waterChangeCooldown: snapshot.waterChangeCooldown,
        }];
      })) as Record<TankId, TankSaveData>,
      collection: cloneCollection(this.collection),
      layouts: Object.fromEntries(TANK_IDS.map((tankId) => [tankId, this.savedLayouts[tankId].map((layout) => layout ? { decor: layout.decor.map((d) => ({ ...d })), substrate: layout.substrate } : null)])) as Record<TankId, Array<SavedLayout | null>>,
    };
  }

  markSaved(savedAt: number): void {
    for (const snapshot of Object.values(this.tanks)) {
      snapshot.lastSavedAt = savedAt;
      snapshot.saveError = false;
    }
  }

  markSaveFailed(): void {
    for (const snapshot of Object.values(this.tanks)) snapshot.saveError = true;
  }

  private initializeCollection(): void {
    for (const tankId of TANK_IDS) {
      const snapshot = this.tanks[tankId];
      for (const fish of snapshot.fish) this.registerFish(fish, snapshot, true);
      this.checkUnlocks(snapshot);
    }
  }

  private restore(save: SaveData): void {
    this.activeTankId = save.activeTankId;
    this.collection = cloneCollection(save.collection);
    // Older saves only unlocked a few pieces; the whole catalogue is now open.
    this.collection.unlockedDecor = [...ALL_DECOR_KINDS];
    if (!this.collection.stats) this.collection.stats = { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 };
    if (!this.collection.achievements) this.collection.achievements = [];
    if (!this.collection.observations) this.collection.observations = [];
    this.nextObservationId = Math.max(1, ...(save.collection.observations ?? []).map((observation) => Number(observation.id.match(/(\d+)$/)?.[1] ?? 0))) + 1;
    this.nextEventId = Math.max(1, ...save.collection.events.map((event) => Number(event.id.match(/(\d+)$/)?.[1] ?? 0))) + 1;
    this.nextPhotoId = Math.max(1, ...save.collection.photos.map((photo) => Number(photo.id.match(/(\d+)$/)?.[1] ?? 0))) + 1;
    this.nextFishId = Math.max(
      3,
      ...Object.values(save.tanks).flatMap((tank) => tank.fish.map((fish) => Number(fish.id.match(/(\d+)$/)?.[1] ?? 0))),
      ...save.collection.records.map((record) => Number(record.id.match(/(\d+)$/)?.[1] ?? 0)),
    ) + 1;
    this.savedLayouts = {
      'nano-20': [null, null, null],
      'standard-30': [null, null, null],
      'gallery-60': [null, null, null],
    };
    if (save.layouts) {
      for (const tankId of TANK_IDS) {
        const tankLayouts = save.layouts[tankId];
        if (tankLayouts) {
          for (let slot = 0; slot < 3; slot += 1) {
            const layout = tankLayouts[slot];
            if (layout) this.savedLayouts[tankId][slot] = { decor: layout.decor.map((d) => ({ ...d })), substrate: layout.substrate };
          }
        }
      }
    }
    for (const tankId of TANK_IDS) {
      const tank = save.tanks[tankId];
      this.tanks[tankId] = {
        ...createInitialSnapshot(tankId, this.collection),
        fish: tank.fish.map((fish) => ({ ...fish })),
        food: tank.food.map((pellet) => ({ ...pellet })),
        decor: tank.decor.map((decor) => ({ ...decor })),
        substrate: tank.substrate ?? INITIAL_SUBSTRATE,
        waterQuality: tank.waterQuality,
        elapsedSeconds: tank.elapsedSeconds,
        feedCooldown: tank.feedCooldown,
        filterCooldown: tank.filterCooldown,
        waterChangeCooldown: tank.waterChangeCooldown,
        lastSavedAt: save.savedAt,
      };
      this.nextIds[tankId] = nextIdAfterRestore(tank);
      for (const fish of this.tanks[tankId].fish) this.registerFish(fish, this.tanks[tankId], false);
      this.checkUnlocks(this.tanks[tankId]);
    }
    this.updateAchievements();
  }

  private registerFish(fish: FishState, snapshot: MutableGameSnapshot, emitEvents: boolean): void {
    let record = this.collection.records.find((candidate) => candidate.id === fish.id);
    if (!record) {
      record = {
        id: fish.id,
        name: fish.name,
        speciesId: fish.speciesId,
        tankId: snapshot.activeTankId,
        ageSeconds: fish.ageSeconds,
        growthSeconds: fish.growthSeconds,
        highestStage: fish.highestStage,
        health: fish.health,
        comfort: fish.comfort,
        removed: false,
      };
      this.collection.records.push(record);
      this.trimRecords();
    }
    record.name = fish.name;
    record.ageSeconds = fish.ageSeconds;
    record.growthSeconds = fish.growthSeconds;
    record.highestStage = fish.highestStage;
    record.health = fish.health;
    record.comfort = fish.comfort;
    if (emitEvents && !this.collection.discoveredSpecies.includes(fish.speciesId)) {
      this.collection.discoveredSpecies.push(fish.speciesId);
      this.addEvent({ type: 'discovery', tankId: snapshot.activeTankId, fishId: fish.id, speciesId: fish.speciesId });
      this.addObservation(`首次发现 ${FISH_SPECIES[fish.speciesId].name}。`, fish.id, fish.speciesId);
    }
  }

  private recordGrowth(fish: FishState, snapshot: MutableGameSnapshot): void {
    this.registerFish(fish, snapshot, true);
    const stage = growthStageFor(fish);
    const currentIndex = STAGES.indexOf(fish.highestStage);
    for (let index = currentIndex + 1; index < STAGES.length; index += 1) {
      const reached = STAGES[index];
      if (STAGES.indexOf(stage) < index) break;
      fish.highestStage = reached;
      this.addEvent({
        type: 'growth', tankId: snapshot.activeTankId, fishId: fish.id,
        speciesId: fish.speciesId, stage: reached,
      });
      this.addObservation(`${FISH_SPECIES[fish.speciesId].name} 已成长到${GROWTH_STAGE_LABELS[reached]}阶段。`, fish.id, fish.speciesId);
    }
    const record = this.collection.records.find((candidate) => candidate.id === fish.id);
    if (record) record.highestStage = fish.highestStage;
    this.checkUnlocks(snapshot);
    this.updateAchievements();
  }

  private checkUnlocks(snapshot: MutableGameSnapshot): void {
    const unlocks: DecorKind[] = [];
    const adultCounts = Object.values(this.tanks).flatMap((tank) => tank.fish).filter((fish) => fish.highestStage === 'adult').length;
    if (Object.values(this.tanks).some((tank) => tank.fish.some((fish) => fish.highestStage !== 'juvenile'))) {
      unlocks.push('driftwood');
    }
    if (adultCounts >= 1) unlocks.push('stone-cave');
    if (adultCounts >= 2) unlocks.push('river-stone');
    if (adultCounts >= 3) unlocks.push('moss-rock');
    if (adultCounts >= 5) unlocks.push('fern');
    if (this.collection.discoveredSpecies.length >= 4) unlocks.push('anubias');
    if (this.collection.discoveredSpecies.length >= 5) unlocks.push('branch-arch');
    if (this.collection.discoveredSpecies.length >= 6) unlocks.push('anubias-gold');
    for (const kind of unlocks) {
      if (this.collection.unlockedDecor.includes(kind)) continue;
      this.collection.unlockedDecor.push(kind);
      this.addEvent({ type: 'unlock', tankId: snapshot.activeTankId, decorKind: kind });
    }
  }

  private addEvent(event: Omit<CollectionEvent, 'id' | 'createdAt'>): void {
    this.collection.events.push({
      ...event,
      id: `event-${this.nextEventId++}`,
      createdAt: Date.now(),
    });
    if (this.collection.events.length > MAX_EVENTS) this.collection.events.shift();
  }

  addObservation(text: string, fishId?: string, speciesId?: FishSpeciesId): void {
    if (!this.collection.observations) this.collection.observations = [];
    if (this.collection.observations.some((observation) => observation.text === text && observation.fishId === fishId)) return;
    this.collection.observations.push({
      id: `observation-${this.nextObservationId++}`,
      text,
      tankId: this.activeTankId,
      fishId,
      speciesId,
      createdAt: Date.now(),
    });
    if (this.collection.observations.length > 50) this.collection.observations.shift();
  }

  private ensureStats(): CareStats {
    if (!this.collection.stats) {
      this.collection.stats = { fed: 0, filters: 0, waterChanges: 0, decorPlaced: 0, photosTaken: 0 };
    }
    return this.collection.stats;
  }

  private unlockDecor(kind: DecorKind, hint: string): void {
    if (this.collection.unlockedDecor.includes(kind)) return;
    this.collection.unlockedDecor.push(kind);
    this.addEvent({ type: 'unlock', tankId: this.snapshot.activeTankId, decorKind: kind });
    this.addObservation(`解锁装饰：${DECOR_DEFINITIONS[kind].name}（${hint}）。`);
  }

  private syncAchievementRewards(): void {
    const achievements = this.collection.achievements ?? [];
    if (achievements.includes('decor-practice')) this.unlockDecor('red-rock', '造景练习');
    if (achievements.includes('photo-keeper')) this.unlockDecor('hairgrass', '水景收藏');
  }

  private updateAchievements(): void {
    if (!this.collection.achievements) this.collection.achievements = [];
    if (!this.collection.observations) this.collection.observations = [];
    this.ensureStats();
    for (const goal of STAGE_GOALS) {
      if (this.collection.achievements.includes(goal.id)) continue;
      if (goalProgress(goal, this.snapshot).current >= goal.target) {
        this.collection.achievements.push(goal.id);
        this.addEvent({ type: 'achievement', tankId: this.snapshot.activeTankId, goalId: goal.id });
        this.addObservation(`达成目标「${goal.title}」，获得${goal.reward}。`);
      }
    }
    this.syncAchievementRewards();
  }

  private trimRecords(): void {
    if (this.collection.records.length <= MAX_RECORDS) return;
    const activeIds = new Set(Object.values(this.tanks).flatMap((tank) => tank.fish.map((fish) => fish.id)));
    const removable = this.collection.records.findIndex((record) => !activeIds.has(record.id) && record.removed);
    if (removable >= 0) this.collection.records.splice(removable, 1);
    else this.collection.records.shift();
  }

  private advanceTank(snapshot: MutableGameSnapshot, deltaSeconds: number): void {
    if (snapshot.paused || deltaSeconds <= 0) return;
    snapshot.elapsedSeconds += deltaSeconds;
    snapshot.waterQuality = Math.max(
      0,
      snapshot.waterQuality - deltaSeconds * (0.008 + snapshot.fish.length * 0.0015),
    );
    snapshot.feedCooldown = Math.max(0, snapshot.feedCooldown - deltaSeconds);
    snapshot.filterCooldown = Math.max(0, snapshot.filterCooldown - deltaSeconds);
    snapshot.waterChangeCooldown = Math.max(0, snapshot.waterChangeCooldown - deltaSeconds);

    for (const fish of snapshot.fish) {
      fish.ageSeconds += deltaSeconds;
      const comfortTarget = snapshot.waterQuality >= 75
        ? 100
        : Math.max(0, Math.min(100, (snapshot.waterQuality - 30) * 2.22));
      fish.comfort += (comfortTarget - fish.comfort) * (1 - Math.exp(-deltaSeconds * 0.08));
      fish.health = Math.max(
        45,
        Math.min(100, fish.health + deltaSeconds * (fish.comfort > 70 ? 0.025 : -0.04)),
      );
      if (snapshot.waterQuality >= 55 && fish.comfort >= 45 && fish.hunger < 85) {
        fish.growthSeconds = Math.min(
          FISH_SPECIES[fish.speciesId].growthSeconds,
          fish.growthSeconds + deltaSeconds,
        );
      }
      fish.hunger = Math.min(100, fish.hunger + deltaSeconds * 0.22);
      this.recordGrowth(fish, snapshot);
    }
  }

  private updateTankFood(snapshot: MutableGameSnapshot, deltaSeconds: number): void {
    if (snapshot.paused || deltaSeconds <= 0) return;
    for (let index = snapshot.food.length - 1; index >= 0; index -= 1) {
      const pellet = snapshot.food[index];
      pellet.lifeSeconds -= deltaSeconds;
      pellet.y = Math.max(0.2, pellet.y - deltaSeconds * 0.075);
      pellet.x += Math.sin(snapshot.elapsedSeconds * 0.7 + index) * deltaSeconds * 0.012;
      if (pellet.lifeSeconds <= 0) {
        snapshot.food.splice(index, 1);
        snapshot.waterQuality = Math.max(0, snapshot.waterQuality - 0.6);
      }
    }
  }

  private validatePlacement(
    snapshot: MutableGameSnapshot,
    x: number,
    z: number,
    rotation: number,
    kind: DecorKind,
    excludedId?: string,
  ): { ok: true } | { ok: false; reason: 'bounds' | 'occupied' | 'locked' } {
    if (!excludedId && !this.collection.unlockedDecor.includes(kind)) return { ok: false, reason: 'locked' };
    const definition = DECOR_DEFINITIONS[kind];
    const halfWidth = (
      Math.abs(Math.cos(rotation)) * definition.width +
      Math.abs(Math.sin(rotation)) * definition.depth
    ) / 2;
    const halfDepth = (
      Math.abs(Math.sin(rotation)) * definition.width +
      Math.abs(Math.cos(rotation)) * definition.depth
    ) / 2;
    const tank = TANKS[snapshot.activeTankId];
    if (
      Math.abs(x) + halfWidth > tank.width / 2 - 0.16 ||
      Math.abs(z) + halfDepth > tank.depth / 2 - 0.16
    ) {
      return { ok: false, reason: 'bounds' };
    }

    for (const decor of snapshot.decor) {
      if (decor.id === excludedId) continue;
      const other = DECOR_DEFINITIONS[decor.kind];
      const otherHalfWidth = (
        Math.abs(Math.cos(decor.rotation)) * other.width +
        Math.abs(Math.sin(decor.rotation)) * other.depth
      ) / 2;
      const otherHalfDepth = (
        Math.abs(Math.sin(decor.rotation)) * other.width +
        Math.abs(Math.cos(decor.rotation)) * other.depth
      ) / 2;
      if (
        Math.abs(x - decor.x) < halfWidth + otherHalfWidth + 0.08 &&
        Math.abs(z - decor.z) < halfDepth + otherHalfDepth + 0.08
      ) {
        return { ok: false, reason: 'occupied' };
      }
    }
    return { ok: true };
  }
}
