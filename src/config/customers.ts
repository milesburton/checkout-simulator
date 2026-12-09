import { Category, CustomerProfile, Mobility } from '../sim/types';
import type { MobilitySpec, ProfileSpec } from '../sim/types';

/** Who the customers are, what they buy, how they move and how they feel. */

/** Tempers. Being kept waiting adds up until it reaches a customer's limit. */
export const ANGER = {
  /** Irritation at which somebody snaps. Drawn once per customer. */
  limit: [40, 900],
  perSecondQueuing: 0.5,
  perSecondStuck: 1,
  soldOut: 40,
  /** A self-checkout they cannot reach or fit into. */
  shutOut: 80,
  /** For each second stuck in traffic or waiting for a parking space. */
  perSecondInTraffic: 0.3,
  wronglySuspected: 250,
  /** Seconds that a row with a member of staff lasts. */
  row: [30, 100],
  /** Chance that the member of staff then has to walk away for a while, and for how long. */
  staffUpset: 0.2,
  coolOff: [120, 240],
} as const;

/**
 * How customers feel, from 0 (furious) to 100. Everybody arrives in their own mood, which falls as
 * irritation builds towards the point at which they snap. Illustrative figures.
 */
export const MOOD = {
  start: [55, 90],
  /** Lifts from a member of staff showing them the way, and from reaching a till quickly. */
  shownTheWay: 10,
  quickService: 8,
  quickWithin: 30,
  /** Anybody who leaves below this, loses their temper or is wrongly accused does not come back. */
  wontReturnBelow: 25,
  /** How much walking out hurts: after queuing or reaching the checkouts, and from the door. */
  walkedOut: 40,
  turnedRound: 15,
} as const;

/** What changes somebody's pace as they go round. */
export const PACE = {
  /** Share of their speed that a full trolley costs, and how many items fill one. */
  fullTrolley: 0.25,
  trolleyItems: 50,
  /** How much faster they get as they approach the end of their patience. */
  fedUp: 0.3,
  /** Others on or next to the same tile before it gets slow, and what each one costs. */
  crowd: 2,
  perPerson: 0.12,
  slowest: 0.45,
} as const;

/** How much people slow down near an obstruction, and within how many tiles. */
export const DISRUPTION = {
  restocking: { radius: 1.4, speed: 0.35 },
  incident: { radius: 3, speed: 0.4 },
  spill: { radius: 1.6, speed: 0.4 },
  /** A basket or trolley left on the floor. */
  goBack: { radius: 1.1, speed: 0.6 },
  /** Just inside the entrance, in rain or snow. */
  wetFloor: { radius: 4, speed: 0.65 },
} as const;

/** Every category, roughly in the order shoppers meet them. */
export const CATEGORIES: readonly Category[] = [
  Category.FoodToGo,
  Category.Produce,
  Category.Bakery,
  Category.Dairy,
  Category.Chilled,
  Category.Grocery,
  Category.Frozen,
  Category.Household,
  Category.ToiletRoll,
  Category.Snacks,
  Category.Alcohol,
];

const WEEKLY_SHOP = CATEGORIES.filter(
  (category) => category !== Category.Alcohol && category !== Category.FoodToGo,
);

export const PROFILES: Readonly<Record<CustomerProfile, ProfileSpec>> = {
  [CustomerProfile.Lunch]: {
    weight: 0.35,
    minItems: 1,
    maxItems: 4,
    alcoholChance: 0,
    categories: [Category.FoodToGo],
    patience: [180, 360],
    speed: [1.5, 2.2],
    dwellPerItem: [5, 14],
    selfCheckoutReluctance: 0,
  },
  [CustomerProfile.Regular]: {
    weight: 0.4,
    minItems: 6,
    maxItems: 20,
    alcoholChance: 0.15,
    categories: WEEKLY_SHOP,
    patience: [420, 720],
    speed: [1, 1.5],
    dwellPerItem: [8, 22],
    selfCheckoutReluctance: 15,
  },
  [CustomerProfile.Bulk]: {
    weight: 0.13,
    minItems: 28,
    maxItems: 60,
    alcoholChance: 0.35,
    categories: WEEKLY_SHOP,
    patience: [600, 1080],
    speed: [0.9, 1.3],
    dwellPerItem: [7, 15],
    selfCheckoutReluctance: 120,
  },
  [CustomerProfile.Alcohol]: {
    weight: 0.12,
    minItems: 1,
    maxItems: 6,
    alcoholChance: 1,
    categories: [Category.Snacks, Category.Frozen],
    patience: [300, 540],
    speed: [1.1, 1.6],
    dwellPerItem: [8, 25],
    selfCheckoutReluctance: 20,
  },
};

/**
 * How people get round, and how self-checkouts treat them. Shares and chances are illustrative
 * guesses: machines are built for somebody standing, with both hands free.
 */
export const MOBILITY: Readonly<Record<Mobility, MobilitySpec>> = {
  [Mobility.OnFoot]: {
    weight: 0.89,
    pace: 1,
    reluctance: 0,
    struggles: 0,
    givesUp: 0,
    selfScan: 1,
  },
  [Mobility.Wheelchair]: {
    weight: 0.025,
    pace: 0.75,
    reluctance: 90,
    struggles: 0.7,
    givesUp: 0.45,
    selfScan: 1.6,
  },
  [Mobility.PushedWheelchair]: {
    weight: 0.015,
    pace: 0.8,
    reluctance: 60,
    struggles: 0.4,
    givesUp: 0.5,
    selfScan: 1.3,
  },
  [Mobility.Pushchair]: {
    weight: 0.05,
    pace: 0.9,
    reluctance: 30,
    struggles: 0.35,
    givesUp: 0.35,
    selfScan: 1.4,
  },
  [Mobility.Scooter]: {
    weight: 0.02,
    pace: 0.85,
    reluctance: 120,
    struggles: 0.85,
    givesUp: 0.6,
    selfScan: 1.7,
  },
};
