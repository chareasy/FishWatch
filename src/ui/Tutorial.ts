interface TutorialStep {
  title: string;
  description: string;
  target: string | null;
}

const STEPS: TutorialStep[] = [
  {
    title: '欢迎来到你的自然水景',
    description: '拖动水族箱可以旋转视角，滚轮或双指可以缩放。先慢慢看看这口水景吧。',
    target: '#game-canvas',
  },
  {
    title: '选择喜欢的鱼儿',
    description: '点击右上角的当前水景，可以切换缸体、选择鱼种。鱼儿会持续成长，每种缸体独立保存。',
    target: '#manage-tank',
  },
  {
    title: '投喂与观察',
    description: '点击投喂撒下鱼粮，观察鱼儿聚过来。残饵会影响水质，记得适时维护过滤或换水。',
    target: '#feed-button',
  },
  {
    title: '布置自然水景',
    description: '选择溪石、沉木或水草，再点击缸底放置。也可以套用水景模板，使用撤销和重做慢慢调整。',
    target: '#decor-toggle',
  },
  {
    title: '轻松养护，长期收藏',
    description: '水质良好时鱼儿会持续成长。图鉴会记录发现和成长事件，拍照模式可以收藏你喜欢的水景。',
    target: '#open-collection',
  },
];

export class Tutorial {
  private index = 0;
  private readonly overlay: HTMLElement;
  private readonly title: HTMLElement;
  private readonly description: HTMLElement;
  private readonly progressFill: HTMLElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly skipButton: HTMLButtonElement;
  private highlighted: HTMLElement | null = null;

  constructor(
    private readonly onComplete: () => void,
    private readonly onClose: () => void,
  ) {
    this.overlay = document.querySelector('#tutorial-overlay')!;
    this.title = document.querySelector('#tutorial-title')!;
    this.description = document.querySelector('#tutorial-description')!;
    this.progressFill = document.querySelector('#tutorial-progress-fill')!;
    this.nextButton = document.querySelector('#tutorial-next')!;
    this.skipButton = document.querySelector('#tutorial-skip')!;
    this.nextButton.addEventListener('click', this.onNext);
    this.skipButton.addEventListener('click', this.onSkip);
    document.addEventListener('keydown', this.onKeydown);
  }

  start(): void {
    this.index = 0;
    this.overlay.hidden = false;
    document.body.classList.add('tutorial-open');
    this.showStep();
  }

  close(): void {
    this.overlay.hidden = true;
    document.body.classList.remove('tutorial-open');
    if (this.highlighted) this.highlighted.classList.remove('tutorial-highlight');
    this.highlighted = null;
  }

  dispose(): void {
    this.nextButton.removeEventListener('click', this.onNext);
    this.skipButton.removeEventListener('click', this.onSkip);
    document.removeEventListener('keydown', this.onKeydown);
    this.close();
  }

  private showStep(): void {
    const step = STEPS[this.index];
    if (this.highlighted) this.highlighted.classList.remove('tutorial-highlight');
    this.highlighted = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    this.highlighted?.classList.add('tutorial-highlight');
    this.title.textContent = step.title;
    this.description.textContent = step.description;
    this.progressFill.style.transform = `scaleX(${(this.index + 1) / STEPS.length})`;
    this.nextButton.textContent = this.index === STEPS.length - 1 ? '开始体验' : '下一步';
  }

  private readonly onNext = () => {
    if (this.index >= STEPS.length - 1) {
      this.onComplete();
      return;
    }
    this.index += 1;
    this.showStep();
  };

  private readonly onSkip = () => this.onClose();

  private readonly onKeydown = (event: KeyboardEvent) => {
    if (this.overlay.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.onClose();
    } else if (event.key === 'Enter' && event.target === document.body) {
      event.preventDefault();
      this.onNext();
    }
  };
}
