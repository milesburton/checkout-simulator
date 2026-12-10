/** Things that go badly wrong for a while: what they are, and what they cost. */

export enum Incident {
  /** The card network is down: only cash is taken, and most self-checkouts take no cash. */
  CardOutage = 'Card payments down',
  /** Ordering and stock systems are down: no lorries are sent and app orders stop. */
  CyberAttack = 'Cyber attack',
  /** No power: the store shuts until it comes back, and the freezers start to warm. */
  PowerCut = 'Power cut',
  /** The frozen food cabinets fail: their stock is thrown away and the aisle closed. */
  FreezerFailure = 'Freezer failure',
  /** A few self-checkouts break down and wait for an engineer. */
  CheckoutFault = 'Self-checkout fault',
}

/** One incident: what it was, and from when to when, in seconds since the start of the run. */
export interface IncidentSpell {
  kind: Incident;
  from: number;
  to: number;
}

export interface IncidentStats {
  /** The incident going on now, if there is one. */
  active: IncidentSpell | null;
  /** Incidents that have started so far, in order. */
  log: IncidentSpell[];
  /** Seconds that incidents have been going on. */
  disruptionSeconds: number;
  /** Customers who left their shopping because of an incident, and those sent away at the door. */
  walkedOut: number;
  turnedAway: number;
  /** App orders that could not be placed. */
  ordersRefused: number;
  /** Lorries that were never sent, because nobody could order the stock. */
  lorriesCancelled: number;
  /** Retail value of all that shopping and those orders. */
  salesLost: number;
  /** Frozen items thrown away, and what they cost the store. Included in net profit. */
  itemsWrittenOff: number;
  writtenOffCost: number;
}
