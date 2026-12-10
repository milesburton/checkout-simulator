import { Incident, StoreEvent } from '../sim/types';

/**
 * Incidents: card payments failing, a cyber attack, a power cut and a freezer failure. Each is
 * modelled on things that have happened to UK supermarkets, but every figure here is an
 * illustrative assumption, not retailer data.
 */

/** The incident that each choice of event starts, if any. */
export const EVENT_INCIDENTS: Readonly<Partial<Record<StoreEvent, Incident>>> = {
  [StoreEvent.CardOutage]: Incident.CardOutage,
  [StoreEvent.CyberAttack]: Incident.CyberAttack,
  [StoreEvent.PowerCut]: Incident.PowerCut,
  [StoreEvent.FreezerFailure]: Incident.FreezerFailure,
  [StoreEvent.CheckoutFault]: Incident.CheckoutFault,
};

/** The most that the chance of an incident on a given day can be set to. */
export const MAX_INCIDENT_CHANCE = 0.95;

/** Incidents at random, when there is a chance of them. */
export const RANDOM_INCIDENTS = {
  /**
   * How likely each kind is, relative to the others. Self-checkouts and freezers break down far more
   * often than card networks fail, and power cuts and cyber attacks are rarer still.
   */
  weights: {
    [Incident.CheckoutFault]: 6,
    [Incident.FreezerFailure]: 3,
    [Incident.CardOutage]: 2,
    [Incident.PowerCut]: 1,
    [Incident.CyberAttack]: 0.5,
  } as Readonly<Record<Incident, number>>,
  /** Hours that each kind lasts. A cyber attack usually outlasts the day. */
  hours: {
    [Incident.CardOutage]: [1, 4],
    [Incident.CyberAttack]: [4, 16],
    [Incident.PowerCut]: [0.5, 3],
    [Incident.FreezerFailure]: [1, 3],
    [Incident.CheckoutFault]: [0.5, 3],
  } as Readonly<Record<Incident, readonly [number, number]>>,
} as const;

/** Only cash is taken. Most self-checkouts cannot take cash, so they stop. */
export const CARD_OUTAGE = {
  /** Share of customers with enough cash on them. The rest leave their shopping. */
  carryCash: 0.5,
  /** Share of self-checkouts that also take notes and coins. */
  cashSelfCheckouts: 0.25,
  /** How much longer paying takes when it is all in cash: counting, change and the drawer. */
  tillPayment: 1.6,
  selfPayment: 1.8,
} as const;

/** Ordering and stock systems are down. */
export const CYBER_ATTACK = {
  /** Contactless is switched off, so everybody pays by chip and PIN, which takes a little longer. */
  payment: 1.2,
} as const;

/** No power for tills, lights or freezers. */
export const POWER_CUT = {
  /** Seconds the freezers keep food frozen without power. After that, it is all thrown away. */
  freezersHold: 5400,
  /** Seconds before chilled food (dairy, chilled) passes food-safety thresholds without refrigeration. */
  chilledHold: 14400,
} as const;

/** Self-checkouts that break down together, waiting for an engineer. */
export const CHECKOUT_FAULT = {
  machines: [1, 3],
} as const;
