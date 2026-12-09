import { FORECAST, WEATHERS } from '../../data';
import { clamp } from '../../utils';
import { conditionsFor } from '../conditions';
import type { Conditions } from '../conditions';
import { forecast } from '../forecast';
import type { Spell } from '../forecast';
import { Weather } from '../types';
import type { SimConfig, Sky } from '../types';

const WEATHER_NEWS: Readonly<Record<Weather, string>> = {
  [Weather.Fine]: 'The weather has brightened up',
  [Weather.Rain]: 'It has started to rain',
  [Weather.Snow]: 'It has started to snow',
  [Weather.Cold]: 'It has turned cold',
  [Weather.Hot]: 'It has turned hot',
};

/** The weather through the day, and the conditions it makes for shoppers. */
export class Skies {
  conditions: Conditions;

  private readonly spells: Spell[];
  private spell = 0;

  constructor(private readonly config: SimConfig) {
    this.conditions = conditionsFor(config);
    this.spells = forecast(config);
  }

  /** Moves on to the next spell when it is due. Returns the news if the weather has changed. */
  update(clock: number): string | null {
    const next = this.spells[this.spell + 1];
    if (!next || clock < next.from) return null;
    this.spell++;
    this.conditions = conditionsFor({ ...this.config, weather: next.weather });
    return WEATHER_NEWS[next.weather];
  }

  at(clock: number): Sky {
    const { from, weather: now } = this.spells[this.spell];
    const before = this.spells[this.spell - 1]?.weather ?? now;
    const next = this.spells[this.spell + 1];
    const since = clock - from;
    return {
      now,
      before,
      sky: before === now ? 1 : clamp(since / FORECAST.fade, 0, 1),
      ground: before === now ? 1 : clamp(since / FORECAST.ground, 0, 1),
      next: next ? { weather: next.weather, inSeconds: next.from - clock } : null,
    };
  }

  /** The floor by the door stays wet until the ground outside has dried. */
  floorIsWet(clock: number): boolean {
    const { before, ground } = this.at(clock);
    return this.conditions.wetFloor || (ground < 1 && WEATHERS[before].wetFloor === true);
  }
}
