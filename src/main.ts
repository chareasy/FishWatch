import { isShowroomId } from './assets/AssetCatalog';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');

if (!canvas) {
  throw new Error('Missing #game-canvas element.');
}

const loadingTitle = document.querySelector<HTMLElement>('#loading-title')!;
const loadingPercent = document.querySelector<HTMLElement>('#loading-percent')!;
const loadingProgress = document.querySelector<HTMLElement>('#loading-progress')!;
const loadingProgressFill = document.querySelector<HTMLElement>('#loading-progress-fill')!;
const loadingPhase = document.querySelector<HTMLElement>('#loading-phase')!;
const loadingState = document.querySelector<HTMLElement>('#loading-state')!;
const app = document.querySelector<HTMLElement>('#app')!;

delete app.dataset.ready;
loadingState.hidden = false;
loadingTitle.textContent = '正在加载水景';
loadingPercent.textContent = '0%';
loadingProgress.setAttribute('aria-valuenow', '0');
loadingProgressFill.style.transform = 'scaleX(0)';
loadingPhase.textContent = '准备水族箱…';

const onLoadingProgress = (percent: number, phase: string) => {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  loadingTitle.textContent = value === 100 ? '水景已就绪' : '正在加载水景';
  loadingPercent.textContent = `${value}%`;
  loadingProgress.setAttribute('aria-valuenow', String(value));
  loadingProgressFill.style.transform = `scaleX(${value / 100})`;
  loadingPhase.textContent = phase;
};

const showroomId = new URLSearchParams(window.location.search).get('show');

if (isShowroomId(showroomId)) {
  document.body.classList.add('showroom-mode');
  const { Showroom } = await import('./showrooms/Showroom');
  const showroom = new Showroom(canvas, showroomId, onLoadingProgress);
  try {
    await showroom.start();
  } catch (error: unknown) {
    console.error(error);
    showroom.dispose();
    loadingState.hidden = false;
    loadingTitle.textContent = '展厅加载失败';
    loadingPhase.textContent = '请刷新页面重试。';
  }
  if (import.meta.hot) {
    import.meta.hot.dispose(() => showroom.dispose());
  }
} else {
  const { Game } = await import('./game/Game');
  const game = new Game(canvas, onLoadingProgress);
  void game.start().catch((error: unknown) => {
    console.error(error);
    game.dispose();
    loadingTitle.textContent = '水景加载失败';
    loadingPhase.textContent = '请刷新页面重试。';
  });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      game.dispose();
    });
  }
}
