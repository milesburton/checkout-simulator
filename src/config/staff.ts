/** Staff wages and breaks. */

export const STAFF = {
  speed: 1.5,
  /** Every cashier gets one break in this many seconds, staggered so they do not all go at once. */
  breakEvery: 120 * 60,
  breakLength: 15 * 60,
  /** Share of manned lanes that stay open whatever else needs doing. */
  minimumOpen: 0.5,
  /**
   * Nobody is pulled off a till for restocking while queues are longer than this on average, unless
   * a department is about to sell out.
   */
  longQueue: 2,
} as const;
