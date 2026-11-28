import type { GameIntent } from '../game/types';

export class InputController {
  constructor(private readonly onIntent: (intent: GameIntent) => void) {
    window.addEventListener('keydown', this.onKeyDown);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.repeat || document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    if (event.code === 'KeyR') {
      this.onIntent({ type: 'reset-camera' });
    } else if (event.code === 'KeyF') {
      this.onIntent({ type: 'feed' });
    } else if (event.code === 'Escape') {
      this.onIntent({ type: 'close-decor' });
    } else if (event.code === 'Space' && !(target instanceof HTMLButtonElement)) {
      event.preventDefault();
      this.onIntent({ type: 'toggle-pause' });
    } else if (event.code === 'KeyH') {
      this.onIntent({ type: 'toggle-ui' });
    }
  };
}
