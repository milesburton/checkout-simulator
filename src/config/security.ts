/** Theft, security guards, the police and the door alarm. */

export const THEFT = {
  thievesPerHour: 8,
  trolleyDashShare: 0.35,
  shoplifterItems: [2, 4],
  dashItems: [10, 18],
  stops: 2,
  runningSpeed: 3,
  guardSpeed: 2.5,
  /** Chance of being noticed each time something is taken. */
  noticedByChance: 0.05,
  noticedOnCamera: 0.25,
  noticedByNearbyStaff: 0.4,
  /** Chance that a guard who gets close enough holds on to them. */
  catchShoplifter: 0.9,
  catchDash: 0.6,
  /** Chance that a self-checkout customer is stopped, having paid for everything or not. */
  suspectInnocent: 0.006,
  suspectGuilty: 0.15,
  /** Chance that the police are called to a suspect at the machine, guilty or not. */
  policeIfGuilty: 1,
  policeIfInnocent: 0.4,
  /** How long a guardian waits for security before dealing with a suspect alone. */
  waitForSecurity: 60,
} as const;

/** Called whenever security catches a thief. The guard cannot leave until they have finished. */
export const POLICE = {
  /** Seconds from the call until officers walk in. Optimistic: real forces often take far longer. */
  response: [240, 600],
  statement: [90, 180],
  speed: 1.6,
  /** Seconds before walking in that the car comes into view, and that they get out of it. */
  drive: 50,
  getOut: 8,
} as const;

/** How shoppers react to the police. Each one reacts once per visit, if they come close enough. */
export const ALARM = {
  radius: 8,
  /** Chance of walking out at once, and otherwise of skipping the rest of the shopping list. */
  walkOut: 0.12,
  cutShort: 0.3,
} as const;
