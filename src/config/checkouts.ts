import { CustomerProfile } from '../sim/types';

/** How long checkouts take, how they go wrong, and how people queue for them. */

/** Speeds in tiles per second and durations in seconds. */
export const TIMING = {
  customerSpeed: [1.1, 1.6],
  guardianSpeed: 1.8,
  guardianPause: [2, 4],
  /** Jobs between call-outs. Any of them is dropped as soon as a light goes red. */
  guardianJob: [10, 25],
  selfScan: [3, 6],
  mannedScan: [1.5, 2.8],
  selfPayment: [12, 28],
  mannedPayment: [15, 35],
  mannedAgeCheck: 6,
  misBagHelp: [6, 14],
  forgottenScanHelp: [10, 22],
  ageCheckHelp: [8, 16],
  suspicionHelp: [90, 180],
  /** Staff lean in to scan and bag for somebody who cannot reach. */
  reachHelp: [25, 50],
  /** With no guardians on shift, a manager eventually comes over. */
  noGuardianDelay: 120,
} as const;

/** Per-item probabilities at the checkout. */
export const ERRORS = {
  misBag: 0.012,
  forgottenScan: 0.012,
  /** Chance that the machine notices a forgotten scan, plus a deterrent effect per guardian. */
  detectionBase: 0.4,
  detectionPerGuardian: 0.1,
  /** Knowing that a receipt is needed to get out makes people more careful. */
  detectionGate: 0.1,
  detectionMax: 0.85,
  /** Cashiers miss items too, just far less often. */
  mannedMissed: 0.001,
} as const;

/** The barrier at the exit of the self-checkouts. */
export const GATE = {
  scan: [2, 5],
  /** Crumpled or missing receipts. */
  failure: 0.06,
  failureDelay: [8, 18],
} as const;

/**
 * How shoppers decide about a queue. Like real shoppers, they judge it by what they can see: how
 * many people are ahead and how full their baskets are. Illustrative figures.
 */
export const QUEUE = {
  /**
   * What somebody will put up with is their patience, scaled by their mood (a grumpy shopper puts
   * up with less), plus a little for every item they have picked: walking away from a full trolley
   * means doing the shop again somewhere else.
   */
  moodScale: [0.6, 1.1],
  perItem: 3,
  investedMost: 120,
  /** Everybody misjudges the wait by their own factor in this range. */
  misjudge: [0.75, 1.35],
  /** Each person ahead makes it look this many seconds longer again: long lines look worse than they are. */
  perPersonAhead: 6,
  /** On reaching the checkouts they walk away rather than join if the wait looks longer than this share of what they will put up with. */
  balkAt: 0.75,
  /** Quick-trip shoppers glance at the checkouts from the door and turn round at this share. */
  doorGlance: 0.9,
  glanceFromDoor: [CustomerProfile.Lunch, CustomerProfile.Alcohol],
  /** Seconds between each look at how the queue is going. */
  lookEvery: 5,
  /** Once queuing they give up when they have waited longer than they will put up with, or when the wait so far plus what is left looks longer than this multiple of it. */
  hopeless: 1.4,
  /** Nobody gives up with this little left to wait. */
  nearFront: 45,
  /** They move to another queue if it looks at least this much quicker, at most this many times. */
  switchGain: 45,
  switchesMost: 2,
} as const;

/** Baskets larger than this only use self-checkouts when there is no manned lane. */
export const SELF_CHECKOUT_ITEM_LIMIT = 25;
