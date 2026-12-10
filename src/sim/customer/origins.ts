import { CATALOG, MOBILITY, PROFILES, PROMOTIONS } from '../../data';
import { createRng, randomChoice, randomInt, weightedChoice } from '../../utils';
import type { Rng } from '../../utils';
import { conditionsFor } from '../conditions';
import type { Conditions } from '../conditions';
import { CustomerProfile, Mobility, Season, Weather } from '../types';
import type { CatalogItem } from '../types';

/** Who arrives: each customer's profile, basket and mobility, decided by the seed and their id so that the same people come whatever the store does. */

export const ORDINARY = conditionsFor({ weather: Weather.Fine, season: Season.Normal });

/** The generator behind everything one customer does. */
export function customerRng(seed: number, id: number): Rng {
  return createRng(seed ^ Math.imul(id, 0x9e3779b1));
}

export function pickProfile(rng: Rng, conditions: Conditions): CustomerProfile {
  return weightedChoice(
    rng,
    Object.values(CustomerProfile).map(
      (profile) => [profile, PROFILES[profile].weight * conditions.profiles[profile]] as const,
    ),
  );
}

export function fillBasket(
  rng: Rng,
  profile: CustomerProfile,
  conditions: Conditions,
): CatalogItem[] {
  const spec = PROFILES[profile];
  const everyday = CATALOG.filter((item) => spec.categories.includes(item.category)).map(
    (item) =>
      [item, conditions.demand[item.category] * (item.offer ? PROMOTIONS.appealBoost : 1)] as const,
  );
  const alcohol = CATALOG.filter((item) => item.ageRestricted);
  const size = Math.max(
    1,
    Math.round(randomInt(rng, spec.minItems, spec.maxItems) * conditions.basketSize),
  );
  const basket = Array.from({ length: size }, () => weightedChoice(rng, everyday));
  if (rng() < spec.alcoholChance * conditions.alcohol) {
    const bottles = randomInt(rng, 1, Math.min(2, size));
    for (let i = 0; i < bottles; i++) basket[i] = randomChoice(rng, alcohol);
  }
  return basket;
}

/** Separate from everything else about a customer, so adding it changed nobody's shopping. */
export function mobilityRng(seed: number, id: number): Rng {
  return customerRng(seed ^ 0x51ed270b, id);
}

export function pickMobility(rng: Rng): Mobility {
  return weightedChoice(
    rng,
    Object.values(Mobility).map((mobility) => [mobility, MOBILITY[mobility].weight] as const),
  );
}

/** How the customer with this id gets about, known before they arrive. */
export function mobilityOf(seed: number, id: number): Mobility {
  return pickMobility(mobilityRng(seed, id));
}

/** What kind of customer will arrive with this id, known before they do. */
export function profileOf(seed: number, id: number, conditions: Conditions): CustomerProfile {
  return pickProfile(customerRng(seed, id), conditions);
}
