import { INITIAL_SPECIES, TANKS } from './config';
import type { GameSnapshot } from './types';

export class GameState {
  private readonly snapshot: GameSnapshot = {
    activeTankId: 'standard-30',
    fish: INITIAL_SPECIES.map((speciesId, index) => ({
      id: `fish-${index + 1}`,
      speciesId,
      ageSeconds: 0,
      health: 100,
      comfort: 100,
    })),
    waterQuality: 100,
    elapsedSeconds: 0,
    paused: false,
  };

  getSnapshot(): Readonly<GameSnapshot> {
    return this.snapshot;
  }

  get activeTank() {
    return TANKS[this.snapshot.activeTankId];
  }

  advance(deltaSeconds: number): void {
    if (this.snapshot.paused) return;
    this.snapshot.elapsedSeconds += deltaSeconds;
    for (const fish of this.snapshot.fish) {
      fish.ageSeconds += deltaSeconds;
    }
  }

  setPaused(paused: boolean): void {
    this.snapshot.paused = paused;
  }

  reset(): void {
    this.snapshot.elapsedSeconds = 0;
    this.snapshot.paused = false;
    for (const fish of this.snapshot.fish) fish.ageSeconds = 0;
  }

  togglePaused(): void {
    this.snapshot.paused = !this.snapshot.paused;
  }
}
