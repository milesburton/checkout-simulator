import type { CheckoutKind } from './checkouts';
import type { Category } from './floor';

/** Who the customers are, what they are doing, and what is recorded when they leave. */

export enum CustomerProfile {
  Lunch = 'Lunch',
  Regular = 'Regular',
  Bulk = 'Bulk',
  Alcohol = 'Alcohol',
}

/** How somebody gets round the store. Independent of what they came to buy. */
export enum Mobility {
  OnFoot = 'On foot',
  Wheelchair = 'Wheelchair',
  /** In a wheelchair, pushed by somebody walking behind. */
  PushedWheelchair = 'Pushed in a wheelchair',
  /** A parent pushing a baby or toddler. */
  Pushchair = 'Pushchair',
  Scooter = 'Mobility scooter',
}

export interface MobilitySpec {
  /** Relative share of arrivals. */
  weight: number;
  /** Walking speed as a share of what they would manage on foot. */
  pace: number;
  /** Extra seconds of waiting they would accept to avoid a self-checkout. */
  reluctance: number;
  /** Chance that a self-checkout defeats them: too high, too narrow, or no room for the buggy. */
  struggles: number;
  /** Of those, the share who go to a till rather than wait for staff, when a till is open. */
  givesUp: number;
  /** How much longer each item takes at a self-checkout, once they get going. */
  selfScan: number;
}

export interface ProfileSpec {
  /** Relative share of arrivals. */
  weight: number;
  minItems: number;
  maxItems: number;
  /** Chance that the basket contains at least one age-restricted item. */
  alcoholChance: number;
  /** Categories this profile shops from (alcohol is handled separately). */
  categories: readonly Category[];
  /** Seconds in a queue before giving up and leaving without buying. */
  patience: readonly [number, number];
  /** Walking speed in an empty aisle, in tiles (about metres) per second. */
  speed: readonly [number, number];
  /** Seconds spent choosing each item. */
  dwellPerItem: readonly [number, number];
  /** Extra seconds of waiting this profile would accept to avoid a self-checkout. */
  selfCheckoutReluctance: number;
}

export enum CustomerState {
  WalkingToShelf = 'Walking to shelf',
  Browsing = 'Browsing',
  WalkingToCheckout = 'Heading to checkouts',
  Queuing = 'Queuing',
  Scanning = 'Scanning',
  AwaitingHelp = 'Waiting for help',
  Paying = 'Paying',
  AtGate = 'Scanning receipt to get out',
  /** Taken ill: they stay where they are until the paramedics take them out. */
  Unwell = 'Taken ill',
  Leaving = 'Leaving',
  Gone = 'Gone',
}

/** Why somebody left without paying for their shopping. */
export enum WalkOut {
  /** Took one look at the queues and walked away. */
  Balked = 'balked',
  /** Gave up after queuing for a while. */
  Reneged = 'reneged',
  /** Saw the queues from the door and never started shopping. */
  TurnedRound = 'turned round',
  /** Frightened off by the police. */
  Fright = 'fright',
  /** Could not pay, or was asked to leave, because of an incident. */
  Incident = 'incident',
}

export interface CustomerMetrics {
  id: number;
  profile: CustomerProfile;
  grossRevenue: number;
  /** Goods cost of everything the customer paid for. */
  goodsCost: number;
  /** Cashier time spent serving this customer. Excludes idle time. */
  laborCost: number;
  /** Guardian time spent helping this customer. Excludes patrol time. */
  guardianCost: number;
  /** True if at least one item left the store unpaid. */
  shrinkage: boolean;
  /** Cost price of the unpaid items. */
  shrinkageCost: number;
  /** Total promotional discount given. */
  promoDiscount: number;
  /** Share of that discount funded by suppliers. */
  promoSupplierFunded: number;
  queueSeconds: number;
  timeInStore: number;
  servedBy: CheckoutKind | null;
  abandoned: boolean;
  /** How they felt on the way out, 0 to 100. */
  mood: number;
  /** Whether this visit put them off coming back. */
  wontReturn: boolean;
  /** Retail value of everything they meant to buy. */
  basketValue: number;
  walkedOut: WalkOut | null;
  /** Times they moved to a quicker queue. */
  switches: number;
}
