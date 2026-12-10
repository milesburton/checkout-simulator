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
};

/** With random incidents switched on. */
export const RANDOM_INCIDENTS = {
  /** Incidents per hour that the store is open: about one every three long trading days. */
  perHour: 0.02,
  /** How likely each kind is, relative to the others. */
  weights: {
    [Incident.CardOutage]: 3,
    [Incident.FreezerFailure]: 3,
    [Incident.PowerCut]: 2,
    [Incident.CyberAttack]: 1,
  } as Readonly<Record<Incident, number>>,
  /** Hours that each kind lasts. A cyber attack usually outlasts the day. */
  hours: {
    [Incident.CardOutage]: [1, 4],
    [Incident.CyberAttack]: [4, 16],
    [Incident.PowerCut]: [0.5, 3],
    [Incident.FreezerFailure]: [1, 3],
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
} as const;
