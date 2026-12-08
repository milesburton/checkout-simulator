import { CATEGORIES, SEASONS, WEATHERS } from '../data';
import { Category, CustomerProfile } from './types';
import type { Effects, SimConfig } from './types';

/** How the weather and the time of year change things. 1 means no change, unless noted. */
export interface Conditions {
  arrivals: number;
  basketSize: number;
  alcohol: number;
  errors: number;
  driving: number;
  /** Walking speed outside. */
  walking: number;
  deliveries: number;
  /** How much people put up with. */
  tolerance: number;
  /** How fast people walk and choose. */
  hurry: number;
  theft: number;
  /** Time between lorries. */
  lorryGap: number;
  /** Extra seconds of waiting people accept to avoid a self-checkout. */
  reluctance: number;
  /** Whether people bring the weather in on their shoes. */
  wetFloor: boolean;
  profiles: Record<CustomerProfile, number>;
  demand: Record<Category, number>;
}

export function conditionsFor({
  weather,
  season,
}: Pick<SimConfig, 'weather' | 'season'>): Conditions {
  const both: readonly Effects[] = [WEATHERS[weather], SEASONS[season]];
  const product = (pick: (effects: Effects) => number | undefined): number =>
    both.reduce((total, effects) => total * (pick(effects) ?? 1), 1);
  const profile = (name: CustomerProfile): number => product((each) => each.profiles?.[name]);
  return {
    arrivals: product((each) => each.arrivals),
    basketSize: product((each) => each.basketSize),
    alcohol: product((each) => each.alcohol),
    errors: product((each) => each.errors),
    driving: product((each) => each.driving),
    walking: product((each) => each.walking),
    deliveries: product((each) => each.deliveries),
    tolerance: product((each) => each.tolerance),
    hurry: product((each) => each.hurry),
    theft: product((each) => each.theft),
    lorryGap: product((each) => each.lorryGap),
    reluctance: both.reduce((sum, each) => sum + (each.reluctance ?? 0), 0),
    wetFloor: both.some((each) => each.wetFloor),
    profiles: {
      [CustomerProfile.Lunch]: profile(CustomerProfile.Lunch),
      [CustomerProfile.Regular]: profile(CustomerProfile.Regular),
      [CustomerProfile.Bulk]: profile(CustomerProfile.Bulk),
      [CustomerProfile.Alcohol]: profile(CustomerProfile.Alcohol),
    },
    demand: Object.fromEntries(
      CATEGORIES.map((category) => [category, product((each) => each.demand?.[category])]),
    ) as Record<Category, number>,
  };
}
