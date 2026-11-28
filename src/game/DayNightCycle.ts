import type { AmbienceId } from '../assets/GameAudio';

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface DayNightState {
  timeOfDay: number;
  clock: string;
  phase: DayPhase;
  phaseLabel: string;
  daylight: number;
  twilight: number;
  ambience: AmbienceId;
}

export const DAY_CYCLE_SECONDS = 300;
const START_TIME_OF_DAY = 8 / 24;
const PHASE_LABELS: Record<DayPhase, string> = {
  dawn: '晨光',
  day: '白天',
  dusk: '黄昏',
  night: '夜晚',
};

function smoothstep(min: number, max: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function phaseAt(timeOfDay: number, daylight: number): DayPhase {
  if (daylight < 0.18) return 'night';
  if (daylight < 0.82) return timeOfDay < 0.5 ? 'dawn' : 'dusk';
  return 'day';
}

export function getDayNightState(elapsedSeconds: number): DayNightState {
  const timeOfDay = ((elapsedSeconds / DAY_CYCLE_SECONDS + START_TIME_OF_DAY) % 1 + 1) % 1;
  const solarElevation = Math.sin((timeOfDay - 0.25) * Math.PI * 2);
  const daylight = smoothstep(-0.8, 0.05, solarElevation);
  const twilight = solarElevation < -0.85
    ? 0
    : Math.max(0, 1 - Math.abs(solarElevation) / 0.55);
  const phase = phaseAt(timeOfDay, daylight);
  const totalMinutes = Math.floor(timeOfDay * 24 * 60 + 1e-7);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return {
    timeOfDay,
    clock: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    phase,
    phaseLabel: PHASE_LABELS[phase],
    daylight,
    twilight,
    ambience: daylight < 0.18 ? 'night-tank' : 'planted-tank',
  };
}
