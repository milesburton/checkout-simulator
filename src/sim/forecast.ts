import { FORECAST } from '../data';
import { createRng, randomRange, weightedChoice } from '../utils';
import { Season, Weather } from './types';
import type { SimConfig } from './types';

export interface Spell {
  from: number;
  weather: Weather;
}

/**
 * The weather for a whole run. It has its own generator and depends on nothing inside the store, so
 * the same seed has the same weather whatever the other settings are.
 */
export function forecast({
  weather,
  season,
  changeableWeather,
  durationMinutes,
  seed,
}: SimConfig): Spell[] {
  const spells: Spell[] = [{ from: 0, weather }];
  if (!changeableWeather) return spells;
  const rng = createRng(seed ^ 0x4cf5ad43);
  let from = randomRange(rng, ...FORECAST.spell);
  let last = weather;
  while (from < durationMinutes * 60) {
    const options = FORECAST.next[last].filter(
      ([each]) => each !== Weather.Hot || season !== Season.Christmas,
    );
    last = weightedChoice(rng, options);
    spells.push({ from, weather: last });
    from += randomRange(rng, ...FORECAST.spell);
  }
  return spells;
}
