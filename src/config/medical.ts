/** Customers and staff who are taken ill, the first aid they get and the ambulance that comes for them. */

/**
 * Illustrative figures, not sourced from a retailer or an ambulance service. Real response times
 * vary widely with the area, the time of day and how serious the call is.
 */
export const MEDICAL = {
  /**
   * People taken ill each hour while the store is open, customers and staff together.
   * Equivalent to roughly one medical incident every two trading days on average.
   */
  perHour: 0.03,
  /** Share of them who are staff rather than customers. */
  staffShare: 0.2,
  /** Seconds from the 999 call until the paramedics walk in. */
  response: [420, 1500],
  /** Seconds the paramedics spend with the patient before taking them out. */
  treatment: [300, 900],
  /** Paramedics' walking speed, and their speed with the patient on a stretcher, in tiles a second. */
  speed: 1.5,
  carrySpeed: 0.9,
  /** Seconds before walking in that the ambulance comes into view, and that the crew get out. */
  drive: 50,
  getOut: 10,
  /** Seconds to load the stretcher into the back of the ambulance. */
  loading: 25,
} as const;
