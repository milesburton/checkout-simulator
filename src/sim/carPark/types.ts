import type { CustomerProfile, Point, VehicleKind } from '../types';

export interface Leg {
  to: Point;
  reverse?: boolean;
  speed: number;
  /** Seconds to stand still at the end. */
  wait?: number;
}

export interface Vehicle {
  id: number;
  kind: VehicleKind;
  colour: number;
  x: number;
  y: number;
  heading: number;
  bay: number | null;
  legs: Leg[];
  /** Visitor it belongs to. Cars without one are there all day, or just passing. */
  owner: number | null;
  waited: number;
  /** Standing at a stop, with the doors open. */
  stopped: boolean;
  /** A taxi waits for its passenger to get in or out. */
  holding: boolean;
  /** Passengers, in a bus or a taxi. */
  aboard: number;
  /** Seconds left of going anyway after waiting too long. */
  pushing: number;
  /** Seconds it has been held up in all. */
  held: number;
  /** Seconds its driver will still wait for a space, or null if they are not looking for one. */
  searching: number | null;
  /** On its way to fill up, or queuing to. Never pushes past what is in front. */
  fuel: boolean;
}

/** Somebody on their way to the store. Couriers have no profile. */
export interface Visitor {
  id: number;
  profile: CustomerProfile | null;
  /** Vehicle a courier uses. Customers come by car or on foot. */
  vehicle?: VehicleKind;
  /** Store clock when they would reach the door if nothing held them up. */
  at: number;
}

export interface Load {
  trolley?: boolean;
  bag?: boolean;
  items: number;
}

export type Step = { to: Point } | { wait: number } | { load: Load };

export interface Walker {
  id: number;
  profile: CustomerProfile | null;
  isThief: boolean;
  isOfficer: boolean;
  /** A paramedic, and somebody they are taking away on a stretcher. */
  isMedic: boolean;
  isPatient: boolean;
  /** A driver at the petrol station. */
  isMotorist: boolean;
  position: Point;
  load: Load;
  speed: number;
  steps: Step[];
  /** Vehicle they get into when they run out of steps. */
  boards: Vehicle | null;
  /** Getting in, as opposed to on the way there or waiting. */
  gettingIn: boolean;
  waitsForBus: boolean;
  /** For somebody on their way in: how long they were held up. */
  inbound: { delay: number } | null;
}

export interface Inbound {
  visitor: Visitor;
  route: Point[];
  vehicle: Vehicle | null;
  /** Earliest time at which they start walking. */
  from: number;
  onBus?: boolean;
  pace: number;
}

/** Somebody who has just reached the entrance. */
export interface Arrival {
  id: number;
  delay: number;
}

/** What a vehicle with its own errand needs from the car park. */
export interface Street {
  /** The store clock at the last update. */
  readonly now: number;
  vehicles: Vehicle[];
  walkers: Walker[];
  newVehicle(kind: VehicleKind): Vehicle;
  newWalker(visitor: Pick<Visitor, 'id' | 'profile'>, from: Point, load: Load): Walker;
}

/** What the turning into the car park needs from it. */
export interface Parking {
  /** The store clock at the last update. */
  readonly now: number;
  readonly vehicles: readonly Vehicle[];
  /** Spaces a vehicle of this kind could have now. */
  freeSpaces(kind: VehicleKind): number;
  /** Picks one of them, or null if there are none. */
  freeBay(kind: VehicleKind): number | null;
  /** Counts down to a driver giving up on the store. Returns true when they do. */
  losesPatience(car: Vehicle, dt: number): boolean;
  /** The driver is not coming after all. */
  lose(car: Vehicle): void;
  /** Sent on past, to come back round to the turning in a while. */
  goRound(vehicle: Vehicle, seconds: number): void;
}
