import { DECOR_DEFINITIONS, FISH_SPECIES, INITIAL_DECOR, INITIAL_SPECIES, TANKS } from './config';
import type { DecorKind, FishSpeciesId, TankDefinition, TankId } from './config';
import type {
  ActionResult,
  DecorPlacementState,
  FishState,
  FoodPelletState,
  GameSnapshot,
  SaveData,
  TankSaveData,
} from './types';

const MAX_FOOD = 24;
const MAX_DECOR = 18;
const FOOD_LIFETIME = 45;
const OFFLINE_CAP_SECONDS = 30 * 60;
const OFFLINE_RATE = 0.35;
const TANK_IDS = Object.keys(TANKS) as TankId[];

interface MutableGameSnapshot extends GameSnapshot {
  fish: FishState[];
  food: FoodPelletState[];
  decor: DecorPlacementState[];
}

export type GrowthStage = 'juvenile' | 'adult';

export function growthStageFor(fish: FishState): GrowthStage {
  return fish.growthSeconds >= FISH_SPECIES[fish.speciesId].growthSeconds ? 'adult' : 'juvenile';
}

export function growthProgressFor(fish: FishState): number {
  return Math.min(1, fish.growthSeconds / FISH_SPECIES[fish.speciesId].growthSeconds);
}

function createInitialSnapshot(tankId: TankId): MutableGameSnapshot {
  const isStarterTank = tankId === 'standard-30';
  return {
    activeTankId: tankId,
    fish: isStarterTank ? INITIAL_SPECIES.map((speciesId, index) => ({
      id: `fish-${index + 1}`,
      speciesId,
      ageSeconds: 0,
      growthSeconds: 0,
      health: 100,
      comfort: 100,
      hunger: 28,
    })) : [],
    food: [],
    decor: isStarterTank ? INITIAL_DECOR.map((decor) => ({ ...decor })) : [],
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

  constructor(save?: SaveData | null) {
    this.tanks = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, createInitialSnapshot(tankId)]),
    ) as Record<TankId, MutableGameSnapshot>;
    this.nextIds = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, tankId === 'standard-30' ? 4 : 1]),
    ) as Record<TankId, number>;
    if (save) this.restore(save);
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
    this.snapshot.fish.push({
      id: `fish-${this.nextIds[this.activeTankId]++}`,
      speciesId,
      ageSeconds: 0,
      growthSeconds: 0,
      health: 100,
      comfort: 100,
      hunger: 28,
    });
    return { ok: true };
  }

  removeFish(id: string): ActionResult {
    const index = this.snapshot.fish.findIndex((fish) => fish.id === id);
    if (index < 0) return { ok: false, reason: 'not-found' };
    this.snapshot.fish.splice(index, 1);
    return { ok: true };
  }

  maintainFilter(): ActionResult {
    if (this.snapshot.filterCooldown > 0) return { ok: false, reason: 'cooldown' };
    this.snapshot.filterCooldown = 45;
    this.snapshot.waterQuality = Math.min(100, this.snapshot.waterQuality + 8);
    return { ok: true };
  }

  changeWater(): ActionResult {
    if (this.snapshot.waterChangeCooldown > 0) return { ok: false, reason: 'cooldown' };
    this.snapshot.waterChangeCooldown = 75;
    this.snapshot.waterQuality = Math.min(100, this.snapshot.waterQuality + 25);
    for (const fish of this.snapshot.fish) fish.comfort = Math.min(100, fish.comfort + 6);
    return { ok: true };
  }

  addDecor(kind: DecorKind, x: number, z: number, rotation = 0): ActionResult {
    if (this.snapshot.decor.length >= MAX_DECOR) return { ok: false, reason: 'capacity' };
    const validation = this.validatePlacement(this.snapshot, x, z, rotation, kind);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    this.snapshot.decor.push({
      id: `decor-${this.nextIds[this.activeTankId]++}`,
      kind,
      x,
      z,
      rotation,
    });
    return { ok: true };
  }

  moveDecor(id: string, x: number, z: number): ActionResult {
    const decor = this.snapshot.decor.find((candidate) => candidate.id === id);
    if (!decor) return { ok: false, reason: 'not-found' };
    const validation = this.validatePlacement(this.snapshot, x, z, decor.rotation, decor.kind, id);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    decor.x = x;
    decor.z = z;
    return { ok: true };
  }

  rotateDecor(id: string): ActionResult {
    const decor = this.snapshot.decor.find((candidate) => candidate.id === id);
    if (!decor) return { ok: false, reason: 'not-found' };
    const rotation = decor.rotation + Math.PI / 4;
    const validation = this.validatePlacement(this.snapshot, decor.x, decor.z, rotation, decor.kind, id);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    decor.rotation = rotation;
    return { ok: true };
  }

  removeDecor(id: string): ActionResult {
    const index = this.snapshot.decor.findIndex((decor) => decor.id === id);
    if (index < 0) return { ok: false, reason: 'not-found' };
    this.snapshot.decor.splice(index, 1);
    return { ok: true };
  }

  placementIssue(
    kind: DecorKind,
    x: number,
    z: number,
    rotation = 0,
    excludedId?: string,
  ): NonNullable<ActionResult['reason']> | null {
    const validation = this.validatePlacement(this.snapshot, x, z, rotation, kind, excludedId);
    return validation.ok ? null : validation.reason;
  }

  setWaterQuality(quality: number): void {
    this.snapshot.waterQuality = Math.max(0, Math.min(100, quality));
  }

  setPaused(paused: boolean): void {
    this.snapshot.paused = paused;
  }

  reset(): void {
    this.tanks = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, createInitialSnapshot(tankId)]),
    ) as Record<TankId, MutableGameSnapshot>;
    this.nextIds = Object.fromEntries(
      TANK_IDS.map((tankId) => [tankId, tankId === 'standard-30' ? 4 : 1]),
    ) as Record<TankId, number>;
    this.activeTankId = 'standard-30';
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
      this.advanceTank(snapshot, simulatedSeconds);
      this.updateTankFood(snapshot, simulatedSeconds);
      snapshot.paused = wasPaused;
    }
  }

  serialize(savedAt: number): SaveData {
    return {
      version: 2,
      savedAt,
      activeTankId: this.activeTankId,
      tanks: Object.fromEntries(TANK_IDS.map((tankId) => {
        const snapshot = this.tanks[tankId];
        return [tankId, {
          fish: snapshot.fish.map((fish) => ({ ...fish })),
          food: snapshot.food.map((pellet) => ({ ...pellet })),
          decor: snapshot.decor.map((decor) => ({ ...decor })),
          waterQuality: snapshot.waterQuality,
          elapsedSeconds: snapshot.elapsedSeconds,
          feedCooldown: snapshot.feedCooldown,
          filterCooldown: snapshot.filterCooldown,
          waterChangeCooldown: snapshot.waterChangeCooldown,
        }];
      })) as Record<TankId, TankSaveData>,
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

  private restore(save: SaveData): void {
    this.activeTankId = save.activeTankId;
    for (const tankId of TANK_IDS) {
      const tank = save.tanks[tankId];
      this.tanks[tankId] = {
        ...createInitialSnapshot(tankId),
        fish: tank.fish.map((fish) => ({ ...fish })),
        food: tank.food.map((pellet) => ({ ...pellet })),
        decor: tank.decor.map((decor) => ({ ...decor })),
        waterQuality: tank.waterQuality,
        elapsedSeconds: tank.elapsedSeconds,
        feedCooldown: tank.feedCooldown,
        filterCooldown: tank.filterCooldown,
        waterChangeCooldown: tank.waterChangeCooldown,
        lastSavedAt: save.savedAt,
      };
      this.nextIds[tankId] = nextIdAfterRestore(tank);
    }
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
      fish.hunger = Math.min(100, fish.hunger + deltaSeconds * 0.22);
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
  ): { ok: true } | { ok: false; reason: 'bounds' | 'occupied' } {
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
