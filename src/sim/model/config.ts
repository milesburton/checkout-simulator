import type { Season, StoreEvent, Weather } from './conditions';

/** The settings a run is made with. */

export interface SimConfig {
  customersPerMinute: number;
  /** Share of checkout positions that are self-service, 0 to 1. */
  selfCheckoutRatio: number;
  guardians: number;
  /** Shop-floor staff who only fill shelves and clear up, the same whoever is on the tills. */
  shelfFillers: number;
  /** Staff who pick app orders and mind the collection desk. With none, guardians hand orders over. */
  orderStaff: number;
  /** Staff who direct drivers in the car park and hold the turning when it is full: 0 to 2. */
  marshals: number;
  /** Sandwiches, drinks and snacks in one place by the door, instead of spread round the store. */
  foodToGo: boolean;
  /** Whether self-checkout customers must scan a receipt to get out. */
  receiptGate: boolean;
  securityGuards: number;
  /** Delivery-app orders collected by couriers. */
  deliveriesPerHour: number;
  /** Lorries bringing stock to the stockroom. */
  lorriesPerHour: number;
  /** At the start of the run, or all the way through if it does not change. */
  weather: Weather;
  changeableWeather: boolean;
  season: Season;
  event: StoreEvent;
  /**
   * When the incident chosen as the event starts, in hours since midnight, or null for a time
   * picked from the seed. How long it lasts, in hours.
   */
  incidentAt: number | null;
  incidentHours: number;
  /**
   * The chance, from 0 to 1, that any given trading day has at least one incident at random, on
   * top of any chosen as the event. 0 for none.
   */
  incidentChance: number;
  /** Whether hoarded products are rationed. */
  purchaseLimit: boolean;
  /** Whether each driver may only buy so much fuel. */
  fuelLimit: boolean;
  /** Opening and closing time, in hours since midnight. */
  opensAt: number;
  closesAt: number;
  /** The same seed always produces the same arrivals and baskets. */
  seed: number;
}
