import { CustomerProfile } from '../sim/types';

/** Everything outside the store: traffic, parking, buses, taxis and the petrol station. */

/** Cars and people in front of the store. Speeds in tiles per second. */
export const OUTSIDE = {
  /** How far ahead visits are planned, and how long before they are due cars come into view. */
  notice: 150,
  drive: 75,
  /** Seconds drivers wait for a parking space before giving up and going elsewhere. */
  spacePatience: [120, 420],
  roadSpeed: 9,
  laneSpeed: 5,
  policeSpeed: 13,
  parkingSpeed: 2,
  courierSpeed: [1.5, 2],
  /** Space left to the vehicle in front, and to somebody crossing. */
  gap: 1.3,
  yieldGap: 1.6,
  /** Seconds before a driver stops waiting for whatever is in front. Longer than any bus stop. */
  patience: 50,
  /** Seconds stuck behind the queue for fuel before pulling out to pass it. */
  overtakeAfter: 12,
  loading: [15, 35],
  /** Share of the customers who do not drive that use a taxi, and that go home by bus. */
  taxi: 0.1,
  busHome: 0.35,
  taxiStop: 12,
  /** Seconds between buses, when the first one stops, and how long they stand there. */
  busEvery: 420,
  firstBus: 200,
  busStop: [22, 38],
  /** Longest that a bus lets more people on, in seconds. The rest wait for the next one. */
  busLongest: 42,
  busPassengers: [5, 12],
  /** Seconds between people getting off and on a bus, and to get into or out of a taxi. */
  getOff: 1.5,
  getOn: 2,
  taxiDoor: 3,
  /** How many more of them avoid the walk home in the wet. */
  wetRides: 1.6,
  /** Seconds between cars that are only passing. */
  passers: [6, 20],
  parkedAllDay: 0.12,
  /** Chance of coming by car. People popping in for lunch mostly walk. */
  drives: {
    [CustomerProfile.Lunch]: 0.1,
    [CustomerProfile.Regular]: 0.7,
    [CustomerProfile.Bulk]: 1,
    [CustomerProfile.Alcohol]: 0.4,
  },
} as const;

/**
 * The petrol station on the road in front of the car park. Prices, margins and rates are illustrative,
 * loosely based on a UK supermarket forecourt in 2021.
 */
export const FUEL = {
  pricePerLitre: 1.36,
  /** Supermarkets make very little on fuel. */
  marginPerLitre: 0.05,
  /** Underground tanks, and how full they are when the store opens. */
  tankLitres: 45_000,
  openingFill: 0.6,
  /** Ordinary drivers stopping for fuel, per hour. */
  driversPerHour: 40,
  litres: [20, 55],
  /** Litres a nozzle delivers each second. */
  flow: 0.65,
  /** Share who pay at the pump; the rest walk to the kiosk. */
  payAtPump: 0.35,
  payAtPumpSeconds: [12, 20],
  kioskSeconds: [18, 40],
  /** Seconds to get out of the car and back in. */
  doorSeconds: 6,
  /** Drivers waiting on the road give up after this long, in seconds. */
  patience: [240, 900],
  /** A tanker is ordered below this share, and takes this long to come. */
  reorderBelow: 0.3,
  tankerDelay: [600, 1200],
  /** Litres a tanker brings, and how fast it unloads them. */
  tankerLitres: 36_000,
  unloadPerSecond: 30,
  /** Most a driver may spend when there is a limit. */
  limitPounds: 30,
} as const;

/** What changes during a petrol crisis: more drivers, who join the queue because it is there. */
export const FUEL_CRISIS = {
  /** Ordinary demand is multiplied by this, and grows by `perQueued` for every car already waiting. */
  demand: 4.5,
  perQueued: 0.03,
  most: 2,
  /** Drivers who do not need fuel only top up. */
  litres: [12, 45],
  /** Drivers wait longer, because they think there will be none tomorrow. */
  patience: [600, 1800],
  /** Tanks start lower, and tankers take far longer to come. */
  openingFill: 0.08,
  tankerDelay: [1800, 4800],
} as const;
