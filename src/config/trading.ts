/** Opening hours, money, and whether customers come back. */

/**
 * The trading day. A run starts shortly before the doors open, with the first customers queuing
 * outside, and ends once the last customer has left after closing. Illustrative figures.
 */
export const TRADING = {
  /** Seconds before opening that a run starts. */
  before: 600,
  /**
   * Arrivals in each hour of the day (0 is midnight), as a share of the busiest time. A typical
   * weekday: quiet first thing, a lunchtime rush, and a bigger peak after work.
   */
  footfall: [
    0.05, 0.03, 0.02, 0.02, 0.03, 0.1, 0.2, 0.35, 0.5, 0.55, 0.65, 0.8, 1, 0.9, 0.65, 0.7, 0.85, 1,
    0.9, 0.6, 0.4, 0.25, 0.15, 0.08,
  ],
  /** Early birds who wait outside for the doors, as a share of the busiest rate. */
  early: 0.15,
  /** Seconds between each person let in when the doors open. */
  letIn: 0.8,
  /** Lunch shoppers are this many times as common over lunch, and this share as common otherwise. */
  lunch: { from: 11.5, to: 14, rush: 2.5, otherwise: 0.5 },
  /** Seconds before closing that customers are told the store is about to close. */
  announce: 900,
  /** If the last customers have still not gone this long after closing, the run ends anyway. */
  overrun: 3 * 3600,
} as const;

/** Money assumptions, in pounds. Illustrative figures, not sourced from a retailer. */
export const ECONOMICS = {
  /** Share of the retail price left after paying for the goods. */
  grossMargin: 0.25,
  /** Hourly cost of each kind of work. Time that till staff spend filling shelves is shop-floor work. */
  shopFloorPerHour: 13,
  cashierPerHour: 14.5,
  guardianPerHour: 15,
  securityPerHour: 15.5,
  warehousePerHour: 17,
  /** Purchase, maintenance and software for one self-checkout, spread per trading hour. */
  selfCheckoutPerHour: 1.5,
  /** Share of a delivery order's value that the app keeps. */
  deliveryCommission: 0.15,
} as const;

/** Values the custom lost when somebody will not come back. Illustrative. */
export const RETURN_BUSINESS = {
  /** How many more visits a year a typical customer would have made. */
  visitsPerYear: 26,
} as const;

/** Shelf promotions and their effect on demand. */
export const PROMOTIONS = {
  /**
   * How much more likely a customer is to pick a promoted item compared with the same item at full
   * price. A multiplier on the demand weight used in basket filling.
   */
  appealBoost: 1.6,
} as const;

/**
 * Fixed costs that run regardless of how busy the store is. These cover staff not on the shop floor
 * (managers, HR, finance, IT), rent and rates, energy, and central/distribution costs. They accrue
 * pro-rata over the trading day.
 *
 * Calibrated so a normal, fully-staffed day lands around a 4% net margin — in line with a large UK
 * supermarket's adjusted operating profit. Illustrative figures.
 */
export const OVERHEADS = {
  /** Seconds in the trading day these costs are spread across. */
  tradingSeconds: 14 * 3600,
  /**
   * Total fixed cost per trading day. Broken down roughly as:
   *   - Other staff (managers, back-office, HR, IT): £18,000
   *     (makes up for the gap between animated staff wages and the ~12% of sales typical of a UK
   *     large supermarket; animated staff cover only the visible shop floor team)
   *   - Rent, rates and energy: £8,500
   *   - Distribution and central overheads: £3,500
   *
   * Calibrated so a fully-staffed normal day lands around 4% net margin — in line with a
   * large UK supermarket's adjusted operating profit. Illustrative figures.
   */
  dailyFixed: 30000,
} as const;
