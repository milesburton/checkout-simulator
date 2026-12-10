import { Category, CustomerProfile, Season, Weather, StoreEvent } from '../sim/types';
import type { Effects } from '../sim/types';

/** Weather, seasons, forecasts and special events, and how each changes the day. */

/**
 * Weather and season. All multipliers, except `reluctance`, which is extra seconds of waiting people
 * would accept to avoid a self-checkout. Illustrative, like the rest of the figures here.
 */
export const WEATHERS: Readonly<Record<Weather, Effects>> = {
  [Weather.Fine]: {},
  // Fewer people pop out for lunch, more have it delivered, and whoever does come drives.
  [Weather.Rain]: {
    arrivals: 0.88,
    driving: 1.25,
    deliveries: 1.6,
    walking: 1.15,
    reluctance: 8,
    wetFloor: true,
    profiles: { [CustomerProfile.Lunch]: 0.65 },
    demand: { [Category.FoodToGo]: 1.1, [Category.Grocery]: 1.2, [Category.Produce]: 0.85 },
  },
  // Few trips but big ones, stocking up on bread and milk. Lorries struggle to get through. The big
  // shops fill the manned lanes, which pushes everybody else towards the self-checkouts.
  [Weather.Snow]: {
    arrivals: 0.7,
    basketSize: 1.4,
    driving: 0.8,
    deliveries: 1.3,
    walking: 0.75,
    lorryGap: 1.7,
    reluctance: 25,
    wetFloor: true,
    profiles: { [CustomerProfile.Lunch]: 0.4, [CustomerProfile.Bulk]: 1.6 },
    demand: {
      [Category.Bakery]: 2.5,
      [Category.Dairy]: 2.2,
      [Category.Grocery]: 1.6,
      [Category.Frozen]: 0.5,
    },
  },
  [Weather.Cold]: {
    arrivals: 0.95,
    deliveries: 1.2,
    driving: 1.1,
    reluctance: 10,
    profiles: { [CustomerProfile.Lunch]: 0.85 },
    demand: { [Category.Grocery]: 1.4, [Category.Bakery]: 1.2, [Category.Frozen]: 0.7 },
  },
  // Small baskets of drinks, ice cream and salad, and more alcohol, so more age checks.
  [Weather.Hot]: {
    arrivals: 1.1,
    basketSize: 0.85,
    alcohol: 1.4,
    driving: 0.9,
    walking: 0.9,
    tolerance: 0.8,
    hurry: 0.9,
    reluctance: -5,
    profiles: { [CustomerProfile.Lunch]: 1.4, [CustomerProfile.Alcohol]: 1.6 },
    demand: {
      [Category.Produce]: 1.4,
      [Category.Snacks]: 1.8,
      [Category.Frozen]: 2,
      [Category.Grocery]: 0.7,
      [Category.Bakery]: 0.8,
    },
  },
};

export const SEASONS: Readonly<Record<Season, Effects>> = {
  [Season.Normal]: {},
  // More people with fuller baskets. Awkward shapes, security tags and occasional shoppers who do
  // not know the machines all make self-checkouts go wrong more often.
  [Season.Christmas]: {
    arrivals: 1.2,
    basketSize: 1.25,
    alcohol: 1.6,
    errors: 1.8,
    deliveries: 1.2,
    tolerance: 0.8,
    // Everybody is in a hurry.
    hurry: 1.25,
    theft: 1.5,
    profiles: { [CustomerProfile.Bulk]: 1.2, [CustomerProfile.Alcohol]: 1.3 },
    demand: { [Category.Snacks]: 1.6, [Category.Chilled]: 1.4, [Category.Produce]: 1.2 },
  },
};

/** How the weather changes during a run. */
export const FORECAST = {
  /** Seconds that each spell lasts. */
  spell: [420, 1200],
  /** Seconds for the sky to change, and for the ground to dry out or turn white. */
  fade: 60,
  ground: 240,
  /** What can follow each kind of weather, and how likely it is. There is no hot spell at Christmas. */
  next: {
    [Weather.Fine]: [
      [Weather.Rain, 5],
      [Weather.Cold, 2],
      [Weather.Hot, 2],
    ],
    [Weather.Rain]: [
      [Weather.Fine, 5],
      [Weather.Cold, 2],
    ],
    [Weather.Cold]: [
      [Weather.Fine, 3],
      [Weather.Rain, 3],
      [Weather.Snow, 2],
    ],
    [Weather.Snow]: [[Weather.Cold, 1]],
    [Weather.Hot]: [
      [Weather.Fine, 3],
      [Weather.Rain, 2],
    ],
  } as Readonly<Record<Weather, readonly (readonly [Weather, number])[]>>,
} as const;

/** What happens on top of the time of year. */
export const EVENTS: Readonly<Record<StoreEvent, Effects>> = {
  [StoreEvent.None]: {},
  // Incidents change nothing all day: they start and stop during the run (see incidents.ts).
  [StoreEvent.CardOutage]: {},
  [StoreEvent.CyberAttack]: {},
  [StoreEvent.PowerCut]: {},
  [StoreEvent.FreezerFailure]: {},
  [StoreEvent.CheckoutFault]: {},
  // Offices are empty, so few come for lunch. Everybody else stocks up.
  // People save what fuel they have and walk or take the bus instead.
  [StoreEvent.PetrolCrisis]: {
    driving: 0.8,
    tolerance: 0.85,
  },
  [StoreEvent.PanicBuying]: {
    arrivals: 1.3,
    basketSize: 1.2,
    deliveries: 1.6,
    alcohol: 1.2,
    errors: 1.2,
    tolerance: 0.65,
    hurry: 1.1,
    lorryGap: 1.3,
    profiles: { [CustomerProfile.Lunch]: 0.4, [CustomerProfile.Bulk]: 1.6 },
    demand: { [Category.Grocery]: 2, [Category.Household]: 1.5, [Category.Frozen]: 1.3 },
  },
};
