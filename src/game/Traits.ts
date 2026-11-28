import { FISH_SPECIES } from './config';
import type { FishSpeciesId } from './config';

const TEMPERAMENTS = ['活泼', '安静', '好奇', '谨慎', '亲和'];
const HABITS = ['偏爱中上层', '喜欢群游', '靠近水草', '贴底休憩', '探索缸角'];
const FAVORITES = ['水面投喂', '石洞庇护', '沉木遮挡', '水草休憩', '开阔巡游'];

export function fishTrait(speciesId: FishSpeciesId, fishId: string): { title: string; detail: string } {
  const species = FISH_SPECIES[speciesId];
  const seed = fishId.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) + species.id.length;
  return {
    title: `${TEMPERAMENTS[seed % TEMPERAMENTS.length]}性情`,
    detail: `${HABITS[(seed * 7) % HABITS.length]} · ${FAVORITES[(seed * 13) % FAVORITES.length]}`,
  };
}
