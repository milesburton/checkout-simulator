import { MAP_HEIGHT, MAP_WIDTH, OUTSIDE, POLICE, PROFILES } from '../data';
import { LAYOUT } from '../tileMap';
import { clamp, createRng, followPath, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import type { Conditions } from './conditions';
import { CustomerProfile, VehicleKind } from './types';
import type { Point } from './types';

/**
 * Everything outside: traffic, buses, taxis, lorries, parked cars, and people walking between their car or the
 * street and the doors. It runs on the store's clock but never changes what happens inside, so
 * results do not depend on it. Positions are in tiles, with whole numbers at tile corners.
 */

const LEFT = -14;
const RIGHT = MAP_WIDTH + 10;

export const CAR_PARK = {
  left: LEFT,
  right: RIGHT,
  top: MAP_HEIGHT,
  bottom: MAP_HEIGHT + 41,
  pavement: 3,
  /** Top edge of each lane between the bays. Traffic runs one way, left to right. */
  lanes: [MAP_HEIGHT + 3, MAP_HEIGHT + 19, MAP_HEIGHT + 35],
  laneWidth: 6,
  /** Top edge of each row of bays, and which lane it is reached from. */
  rows: [
    { top: MAP_HEIGHT + 9, lane: 0 },
    { top: MAP_HEIGHT + 14, lane: 1 },
    { top: MAP_HEIGHT + 25, lane: 1 },
    { top: MAP_HEIGHT + 30, lane: 2 },
  ],
  firstBayX: LEFT + 5.5,
  bayWidth: 2.6,
  bayDepth: 5,
  baysPerRow: Math.floor((RIGHT - LEFT - 11) / 2.6),
  /** Columns of bays given up for footpaths to the entrance and the exit. */
  walkways: { entrance: 5, exit: 12 },
  /** Columns of bays given up for returning trolleys. */
  trolleyReturns: [8, 17],
  /** Columns of wider-marked accessible bays in the row nearest the store. */
  accessible: [4, 6, 11, 13],
  /** Two-wheelers park along the kerb between the two crossings. */
  courierBays: { x: 9, y: MAP_HEIGHT + 3, width: 1.1, depth: 1.8, count: 8 },
  /** Taxis stop in the first lane, between the crossings, with everybody else stuck behind them. */
  taxiRank: { x: 20, y: MAP_HEIGHT + 5.4 },
  /** Where a police car pulls up, against the kerb just past the exit. */
  policeStop: { x: 30, y: MAP_HEIGHT + 4.1 },
  /** Before the turning into the car park, so a bus holds up whoever wants to turn in. */
  busStop: { x: -22, y: MAP_HEIGHT + 45.8 },
  /** Yard beside the stockroom, and the road that leads to it. */
  yard: { left: MAP_WIDTH, right: MAP_WIDTH + 21, top: 9, bottom: 20 },
  serviceRoad: { left: MAP_WIDTH + 13, right: MAP_WIDTH + 19 },
  /** The public road in front of everything. */
  road: { top: MAP_HEIGHT + 44, bottom: MAP_HEIGHT + 51 },
} as const;

const BAY_COUNT = CAR_PARK.rows.length * CAR_PARK.baysPerRow;
const WAY_IN = LEFT + 2.5;
const WAY_OUT = RIGHT - 2.5;
const NEAR_LANE = CAR_PARK.road.top + 1.8;
const FAR_LANE = CAR_PARK.road.bottom - 1.8;
/** Where vehicles and pedestrians appear and disappear, well out of sight. */
const ROAD_ENDS = { left: -110, right: 170 };
const PATH_ENDS = { left: -60, right: 110 };
/** Line people walk along in front of the store. */
const PATH_Y = MAP_HEIGHT + 2.4;

/** Footpath from the bus stop, beside the car park. */
const BUS_PATH = { x: LEFT - 2, y: CAR_PARK.road.top - 0.9 };
const SERVICE_X = (CAR_PARK.serviceRoad.left + CAR_PARK.serviceRoad.right) / 2;
const DOCK_Y = (LAYOUT.backRooms.dock.from + LAYOUT.backRooms.dock.to + 1) / 2;

/** Length of each kind of vehicle, in tiles. */
export const VEHICLE_LENGTH: Readonly<Record<VehicleKind, number>> = {
  [VehicleKind.Car]: 4.1,
  [VehicleKind.Taxi]: 4.3,
  [VehicleKind.Moped]: 1.6,
  [VehicleKind.Bicycle]: 1.6,
  [VehicleKind.Bus]: 9,
  [VehicleKind.Lorry]: 10,
  [VehicleKind.Police]: 4.1,
};

/** Not a number that any parking bay has. */
const DOCK_BAY = 10_000;
const POLICE_BAY = 10_001;
/** Well clear of the numbers that visitors have. */
const OFFICER_IDS = [900_001, 900_002];

interface Leg {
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
  /** Seconds left of going anyway after waiting too long. */
  pushing: number;
}

/** Somebody on their way to the store. Couriers have no profile. */
export interface Visitor {
  id: number;
  profile: CustomerProfile | null;
  /** Vehicle a courier uses. Customers come by car or on foot. */
  vehicle?: VehicleKind;
  /** Store clock when they walk through the door. */
  at: number;
}

export interface Load {
  trolley?: boolean;
  bag?: boolean;
  items: number;
}

type Step = { to: Point } | { wait: number } | { load: Load };

export interface Walker {
  id: number;
  profile: CustomerProfile | null;
  isThief: boolean;
  isOfficer: boolean;
  position: Point;
  load: Load;
  speed: number;
  steps: Step[];
  /** Vehicle they get into when they run out of steps. */
  boards: Vehicle | null;
  waitsForBus: boolean;
}

interface Inbound {
  visitor: Visitor;
  route: Point[];
  vehicle: Vehicle | null;
  /** Time at which the bus they are on is due to stop. */
  busAt?: number;
}

export class CarPark {
  vehicles: Vehicle[] = [];
  walkers: Walker[] = [];

  private readonly rng: Rng;
  private inbound: Inbound[] = [];
  /** Vehicles that come into view later on. */
  private scheduled: { at: number; vehicle: Vehicle }[] = [];
  private nextBus: number = OUTSIDE.firstBus;
  private lorry: Vehicle | null = null;
  private police: { at: number; car: Vehicle | null; gotOut: boolean } | null = null;
  private clock = 0;
  private nextId = 0;
  private untilPasser = 2;

  constructor(
    seed: number,
    private readonly conditions: Conditions,
  ) {
    this.rng = createRng(seed ^ 0x2c1b3c6d);
    // Staff, and people visiting other shops.
    for (let bay = 0; bay < BAY_COUNT; bay++) {
      if (isParkingBay(bay) && this.rng() < OUTSIDE.parkedAllDay) {
        this.park(this.createVehicle(VehicleKind.Car), bay);
      }
    }
  }

  /** Sets somebody off so that they reach the door on time. Called well before they get there. */
  expect(visitor: Visitor, clock: number): void {
    const kind = this.travelsBy(visitor);
    const bay = kind === null || kind === VehicleKind.Taxi ? null : this.freeBay(kind);
    const early = visitor.at - clock >= OUTSIDE.notice * 0.9;
    if (kind === VehicleKind.Taxi && early) {
      const taxi = this.callTaxi(visitor.at - 50);
      this.inbound.push({ visitor, vehicle: taxi, route: taxiRoute(entranceDoor()).reverse() });
      return;
    }
    if (kind === null || bay === null) {
      this.inbound.push(
        this.busFor(visitor) ?? {
          visitor,
          vehicle: null,
          route: this.streetRoute(entranceDoor()),
        },
      );
      return;
    }
    const vehicle = this.createVehicle(kind);
    vehicle.owner = visitor.id;
    const route = [...routeFromStore(bay, CAR_PARK.walkways.entrance, entranceDoor())].reverse();
    this.inbound.push({ visitor, vehicle, route });
    if (!early) {
      // Only at the start of a run: they were parked before the store opened.
      this.park(vehicle, bay);
      return;
    }
    const spot = bayCentre(bay);
    const lane = laneOf(bay);
    Object.assign(vehicle, { x: ROAD_ENDS.left + this.rng() * 30, y: NEAR_LANE, bay });
    vehicle.legs = [
      { to: { x: WAY_IN, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: spot.x, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: spot, speed: OUTSIDE.parkingSpeed },
    ];
    this.vehicles.push(vehicle);
  }

  /** They have walked through the door. */
  entered(id: number): void {
    for (const { visitor, vehicle } of this.inbound) {
      if (visitor.id === id && vehicle) vehicle.holding = false;
    }
    this.inbound = this.inbound.filter((each) => each.visitor.id !== id);
    this.walkers = this.walkers.filter((each) => each.id !== id || each.boards !== null);
  }

  /** They have come out again: back to their vehicle, or off down the pavement. */
  left(visitor: Omit<Visitor, 'at'>, load: Load): void {
    const isCourier = visitor.profile === null;
    const door = isCourier ? entranceDoor() : exitDoor();
    const vehicle = this.vehicles.find((each) => each.owner === visitor.id) ?? null;
    const walker = this.createWalker(visitor, door, load);
    if (vehicle === null || vehicle.bay === null) {
      const roll = isCourier || load.trolley ? 1 : this.rng();
      let route = [...this.streetRoute(door)].reverse();
      if (roll < OUTSIDE.taxi) {
        walker.boards = this.callTaxi(this.clock);
        route = taxiRoute(door);
      } else if (roll < OUTSIDE.taxi + OUTSIDE.busHome) {
        walker.waitsForBus = true;
        route = this.busRoute(door);
      }
      walker.steps = route.map((to) => ({ to }));
    } else {
      const { entrance, exit } = CAR_PARK.walkways;
      const route = routeFromStore(vehicle.bay, isCourier ? entrance : exit, door);
      walker.boards = vehicle;
      const driverDoor = route[route.length - 1];
      const boot = route[route.length - 2];
      walker.steps = route.slice(0, -1).map((to) => ({ to }));
      if (load.trolley) {
        const shelter = { x: nearestReturn(boot.x), y: boot.y };
        walker.steps.push(
          { wait: randomRange(this.rng, ...OUTSIDE.loading) },
          { load: { trolley: true, items: 0 } },
          { to: shelter },
          { wait: 3 },
          { load: { items: 0 } },
          { to: boot },
        );
      } else if (load.bag) {
        walker.steps.push({ wait: 4 }, { load: { items: 0 } });
      }
      walker.steps.push({ to: driverDoor }, { wait: 2 });
    }
    this.walkers.push(walker);
  }

  /** Runs for it. */
  thiefEscaped(id: number, door: Point, load: Load): void {
    const from = doorway(door);
    const thief = this.createWalker({ id, profile: null }, from, load);
    thief.isThief = true;
    thief.speed = 3;
    thief.steps = [...this.streetRoute(from)].reverse().map((to) => ({ to }));
    this.walkers.push(thief);
  }

  /** Sets a lorry off towards the stockroom. It has WAREHOUSE.notice seconds to get there. */
  sendLorry(): void {
    const lorry = this.createVehicle(VehicleKind.Lorry);
    Object.assign(lorry, { x: ROAD_ENDS.left, y: NEAR_LANE, bay: DOCK_BAY });
    lorry.legs = [
      { to: { x: SERVICE_X, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: { x: SERVICE_X, y: DOCK_Y }, speed: OUTSIDE.laneSpeed },
      { to: bayCentre(DOCK_BAY), reverse: true, speed: OUTSIDE.parkingSpeed },
    ];
    this.lorry = lorry;
    this.vehicles.push(lorry);
  }

  /** Unloading starts on time, so if traffic held the lorry up it is moved to the dock now. */
  dockLorry(): void {
    if (!this.lorry) return;
    Object.assign(this.lorry, bayCentre(DOCK_BAY), { legs: [], heading: 0 });
  }

  lorryLeaves(): void {
    if (!this.lorry) return;
    this.lorry.bay = null;
    this.lorry.legs = [
      { to: { x: SERVICE_X, y: DOCK_Y }, speed: OUTSIDE.parkingSpeed },
      { to: { x: SERVICE_X, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
    this.lorry = null;
  }

  /** Officers will walk in at the given time. */
  expectPolice(at: number): void {
    this.police = { at, car: null, gotOut: false };
  }

  /** They have come out again, with whoever they arrested. */
  policeLeave(thieves: readonly number[]): void {
    const car = this.police?.car;
    if (!car) return;
    this.police = null;
    const route = policeRoute();
    const party = [...OFFICER_IDS, ...thieves].map((id, place) => {
      const walker = this.createWalker({ id, profile: null }, route[0], { items: 0 });
      const isOfficer = OFFICER_IDS.includes(id);
      const steps = route.slice(1).map((to) => ({ to: { x: to.x + place * 0.5, y: to.y } }));
      return Object.assign(walker, {
        isOfficer,
        isThief: !isOfficer,
        speed: 1.2,
        steps,
        boards: car,
      });
    });
    this.walkers.push(...party);
  }

  update(dt: number, clock: number): void {
    this.clock = clock;
    this.bringPolice();
    this.runBuses();
    const due = this.scheduled.filter((each) => each.at <= clock);
    if (due.length > 0) {
      this.scheduled = this.scheduled.filter((each) => each.at > clock);
      this.vehicles.push(...due.map((each) => each.vehicle));
    }
    this.untilPasser -= dt;
    if (this.untilPasser <= 0) {
      this.untilPasser = randomRange(this.rng, ...OUTSIDE.passers);
      this.addPasser();
    }
    this.setOffWalking(clock);
    for (const walker of this.walkers) this.walk(walker, dt);
    const busIsIn = this.busIsIn();
    this.walkers = this.walkers.filter(
      (each) => each.steps.length > 0 || each.boards !== null || (each.waitsForBus && !busIsIn),
    );

    const moving = this.vehicles.filter((each) => each.legs.length > 0);
    for (const vehicle of moving) this.drive(vehicle, moving, dt);
    this.vehicles = this.vehicles.filter((each) => each.legs.length > 0 || each.bay !== null);
  }

  private bringPolice(): void {
    const { police } = this;
    if (!police) return;
    const left = police.at - this.clock;
    if (!police.car && left <= POLICE.drive) {
      const car = this.createVehicle(VehicleKind.Police);
      const lane = CAR_PARK.lanes[0] + CAR_PARK.laneWidth / 2;
      const { x } = CAR_PARK.policeStop;
      Object.assign(car, { x: ROAD_ENDS.left, y: NEAR_LANE, bay: POLICE_BAY });
      car.legs = [
        { to: { x: WAY_IN, y: NEAR_LANE }, speed: OUTSIDE.policeSpeed },
        { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
        { to: { x: x - 6, y: lane }, speed: OUTSIDE.laneSpeed },
        { to: CAR_PARK.policeStop, speed: OUTSIDE.laneSpeed },
      ];
      police.car = car;
      this.vehicles.push(car);
    }
    if (police.car && !police.gotOut && left <= POLICE.getOut) {
      police.gotOut = true;
      // Like lorries, they are on time even if the traffic was not.
      Object.assign(police.car, CAR_PARK.policeStop, { legs: [], heading: 0 });
      const route = policeRoute().reverse();
      OFFICER_IDS.forEach((id, place) => {
        const walker = this.createWalker({ id, profile: null }, route[0], { items: 0 });
        walker.isOfficer = true;
        walker.position.x += place * 0.8;
        walker.speed = pathLength(route) / Math.max(1, left);
        walker.steps = route.slice(1).map((to) => ({ to: { x: to.x + place * 0.6, y: to.y } }));
        this.walkers.push(walker);
      });
    }
  }

  private runBuses(): void {
    // Time for a bus to get from the end of the road to its stop.
    const lead = (CAR_PARK.busStop.x - ROAD_ENDS.left) / OUTSIDE.roadSpeed;
    if (this.clock < this.nextBus - lead) return;
    this.nextBus += OUTSIDE.busEvery;
    const bus = this.createVehicle(VehicleKind.Bus);
    Object.assign(bus, { x: ROAD_ENDS.left, y: NEAR_LANE });
    const wait = randomRange(this.rng, ...OUTSIDE.busStop);
    bus.legs = [
      { to: CAR_PARK.busStop, speed: OUTSIDE.roadSpeed, wait },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
    this.vehicles.push(bus);
  }

  private busIsIn(): boolean {
    return this.vehicles.some((each) => each.kind === VehicleKind.Bus && each.stopped);
  }

  /** Puts somebody on a bus, if one stops at the right time for them. */
  private busFor(visitor: Visitor): Inbound | null {
    if (visitor.profile === null) return null;
    const route = this.busRoute(entranceDoor()).reverse();
    const walk = pathLength(route) / (OUTSIDE.walkSpeed * this.conditions.walking);
    const since = (visitor.at - OUTSIDE.firstBus) % OUTSIDE.busEvery;
    if (since < walk || since > walk + 40) return null;
    return { visitor, route, vehicle: null, busAt: visitor.at - since };
  }

  /** Comes into view at the given time, stops at the rank, and goes once the passenger is sorted. */
  private callTaxi(at: number): Vehicle {
    const taxi = this.createVehicle(VehicleKind.Taxi);
    const lane = CAR_PARK.lanes[0] + CAR_PARK.laneWidth / 2;
    const { x, y } = CAR_PARK.taxiRank;
    Object.assign(taxi, { x: ROAD_ENDS.left + 20, y: NEAR_LANE, holding: true });
    taxi.legs = [
      { to: { x: WAY_IN, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: x - 6, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x, y }, speed: OUTSIDE.laneSpeed, wait: OUTSIDE.taxiStop },
      { to: { x: x + 6, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: WAY_OUT, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: WAY_OUT, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
    this.scheduled.push({ at, vehicle: taxi });
    return taxi;
  }

  /** From a door to a place in the line at the bus stop. */
  private busRoute(door: Point): Point[] {
    return [
      door,
      { x: door.x, y: PATH_Y },
      { x: BUS_PATH.x, y: PATH_Y },
      { x: BUS_PATH.x, y: BUS_PATH.y },
      { x: CAR_PARK.busStop.x - 2.5 + this.rng() * 5, y: BUS_PATH.y + this.rng() * 0.5 },
    ];
  }

  /** People get out of their car, or come into view, just in time to reach the door when due. */
  private setOffWalking(clock: number): void {
    const busIsIn = this.busIsIn();
    this.inbound = this.inbound.filter(({ visitor, route, vehicle, busAt }) => {
      const pace = this.usualPace(visitor.profile);
      const length = pathLength(route);
      const left = Math.max(0.1, visitor.at - clock);
      if (busAt !== undefined) {
        // Everybody gets off at once. If the bus is badly delayed, they must have walked.
        if (clock < busAt || (!busIsIn && clock < busAt + 25)) return true;
      } else {
        if (length / left < pace) return true;
        if (vehicle?.kind === VehicleKind.Taxi ? !vehicle.stopped : vehicle?.legs.length) {
          return true;
        }
      }
      if (vehicle) vehicle.holding = false;
      const walker = this.createWalker(visitor, route[0], { items: 0 });
      walker.speed = clamp(length / left, 0.7, 3);
      walker.steps = route.slice(1).map((to) => ({ to }));
      this.walkers.push(walker);
      return false;
    });
  }

  private walk(walker: Walker, dt: number): void {
    const step = walker.steps[0];
    if (!step) {
      // In the car, as soon as it is there to get into.
      const { boards } = walker;
      if (boards?.kind === VehicleKind.Police) {
        // Nobody is left behind.
        const party = this.walkers.filter((each) => each.boards === boards);
        if (party.some((each) => each.steps.length > 0)) return;
        for (const each of party) each.boards = null;
        this.policeDriveOff(boards);
        return;
      }
      if (boards?.kind === VehicleKind.Taxi ? boards.stopped : boards?.legs.length === 0) {
        if (boards?.kind === VehicleKind.Taxi) boards.holding = false;
        else if (boards) this.driveOff(boards);
        walker.boards = null;
      }
      return;
    }
    if ('to' in step) {
      if (followPath(walker.position, [step.to], walker.speed * dt)) walker.steps.shift();
    } else if ('wait' in step) {
      step.wait -= dt;
      if (step.wait <= 0) walker.steps.shift();
    } else {
      walker.load = step.load;
      walker.steps.shift();
    }
  }

  private drive(vehicle: Vehicle, moving: readonly Vehicle[], dt: number): void {
    const leg = vehicle.legs[0];
    if (vehicle.stopped) {
      leg.wait = (leg.wait ?? 0) - dt;
      if (leg.wait > 0 || vehicle.holding) return;
      vehicle.stopped = false;
      vehicle.legs.shift();
      return;
    }
    const dx = leg.to.x - vehicle.x;
    const dy = leg.to.y - vehicle.y;
    const distance = Math.hypot(dx, dy);
    vehicle.pushing = Math.max(0, vehicle.pushing - dt);
    if (distance > 0.01) {
      const ux = dx / distance;
      const uy = dy / distance;
      if (vehicle.pushing === 0 && this.isBlocked(vehicle, ux, uy, moving)) {
        vehicle.waited += dt;
        // Nobody waits for ever, so vehicles can never block each other for good.
        if (vehicle.waited > OUTSIDE.patience) Object.assign(vehicle, { pushing: 3, waited: 0 });
        return;
      }
      const direction = Math.atan2(uy, ux) + (leg.reverse ? Math.PI : 0);
      const off = direction - vehicle.heading;
      vehicle.heading +=
        Math.atan2(Math.sin(off), Math.cos(off)) *
        Math.min(1, (dt * 14) / VEHICLE_LENGTH[vehicle.kind]);
      vehicle.waited = 0;
      const step = leg.speed * dt;
      if (step < distance) {
        vehicle.x += ux * step;
        vehicle.y += uy * step;
        return;
      }
    }
    Object.assign(vehicle, { x: leg.to.x, y: leg.to.y });
    if (leg.wait !== undefined) {
      vehicle.stopped = true;
      return;
    }
    vehicle.legs.shift();
    if (vehicle.legs.length === 0 && vehicle.bay !== null) {
      vehicle.heading = bayHeading(vehicle.bay);
    }
  }

  /** Whether a vehicle or a person is close in front. */
  private isBlocked(self: Vehicle, ux: number, uy: number, moving: readonly Vehicle[]): boolean {
    const isAhead = (other: Point, gap: number, width: number): boolean => {
      const rx = other.x - self.x;
      const ry = other.y - self.y;
      const ahead = rx * ux + ry * uy;
      return ahead > 0 && ahead < gap && Math.abs(rx * uy - ry * ux) < width;
    };
    const vehicleAhead = moving.some((other) => {
      const gap = (VEHICLE_LENGTH[self.kind] + VEHICLE_LENGTH[other.kind]) / 2 + OUTSIDE.gap;
      if (other === self || !isAhead(other, gap, 1.7)) return false;
      if (other.stopped) return true;
      const { to } = other.legs[0] ?? { to: other };
      const towardsMe =
        (to.x - other.x) * (self.x - other.x) + (to.y - other.y) * (self.y - other.y) > 0;
      // If two face each other, the one that has been around longer goes first.
      return !towardsMe || other.id < self.id;
    });
    // Parking is slow enough to steer round people.
    if (self.legs[0].speed === OUTSIDE.parkingSpeed) return vehicleAhead;
    return (
      vehicleAhead ||
      this.walkers.some(({ position }) =>
        isAhead(position, VEHICLE_LENGTH[self.kind] / 2 + OUTSIDE.yieldGap, 1.2),
      )
    );
  }

  private policeDriveOff(car: Vehicle): void {
    const lane = CAR_PARK.lanes[0] + CAR_PARK.laneWidth / 2;
    car.bay = null;
    car.legs = [
      { to: { x: car.x + 6, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: WAY_OUT, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: WAY_OUT, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
  }

  private driveOff(vehicle: Vehicle): void {
    if (vehicle.bay === null) return;
    const lane = laneOf(vehicle.bay);
    const { x } = bayCentre(vehicle.bay);
    vehicle.bay = null;
    vehicle.legs = [
      { to: { x, y: lane }, reverse: true, speed: OUTSIDE.parkingSpeed },
      { to: { x: WAY_OUT, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: WAY_OUT, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
  }

  /** Through traffic on the far side of the road. */
  private addPasser(): void {
    const car = this.createVehicle(VehicleKind.Car);
    Object.assign(car, { x: ROAD_ENDS.right, y: FAR_LANE, heading: Math.PI });
    car.legs = [{ to: { x: ROAD_ENDS.left, y: FAR_LANE }, speed: OUTSIDE.roadSpeed }];
    this.vehicles.push(car);
  }

  private travelsBy({ profile, vehicle }: Visitor): VehicleKind | null {
    if (profile === null) return vehicle ?? null;
    const roll = this.rng();
    const drives = Math.min(1, OUTSIDE.drives[profile] * this.conditions.driving);
    if (roll < drives || profile === CustomerProfile.Bulk) return VehicleKind.Car;
    return roll < drives + (1 - drives) * OUTSIDE.taxi ? VehicleKind.Taxi : null;
  }

  /** From out of sight to a door, along the pavement. */
  private streetRoute(door: Point): Point[] {
    const x = this.rng() < 0.6 ? PATH_ENDS.left : PATH_ENDS.right;
    const y = PATH_Y + this.rng() * 0.4;
    return [{ x, y }, { x: door.x, y }, door];
  }

  private park(vehicle: Vehicle, bay: number): void {
    Object.assign(vehicle, bayCentre(bay), { bay, heading: bayHeading(bay) });
    this.vehicles.push(vehicle);
  }

  private createVehicle(kind: VehicleKind): Vehicle {
    return {
      id: this.nextId++,
      kind,
      colour: randomInt(this.rng, 0, 6),
      x: 0,
      y: 0,
      heading: 0,
      bay: null,
      legs: [],
      owner: null,
      waited: 0,
      pushing: 0,
      stopped: false,
      holding: false,
    };
  }

  private createWalker(
    { id, profile }: Pick<Visitor, 'id' | 'profile'>,
    from: Point,
    load: Load,
  ): Walker {
    return {
      id,
      profile,
      isThief: false,
      isOfficer: false,
      position: { ...from },
      load,
      speed: this.paceOf(profile),
      steps: [],
      boards: null,
      waitsForBus: false,
    };
  }

  private paceOf(profile: CustomerProfile | null): number {
    const { walking, hurry } = this.conditions;
    const range = profile === null ? OUTSIDE.courierSpeed : PROFILES[profile].speed;
    return randomRange(this.rng, ...range) * walking * hurry;
  }

  /** The middle of the range, for working out when to set off. */
  private usualPace(profile: CustomerProfile | null): number {
    const [min, max] = profile === null ? OUTSIDE.courierSpeed : PROFILES[profile].speed;
    return ((min + max) / 2) * this.conditions.walking * this.conditions.hurry;
  }

  private freeBay(kind: VehicleKind): number | null {
    const taken = new Set(this.vehicles.map((each) => each.bay));
    if (kind !== VehicleKind.Car) {
      for (let i = 0; i < CAR_PARK.courierBays.count; i++) {
        if (!taken.has(BAY_COUNT + i)) return BAY_COUNT + i;
      }
    }
    const free: number[] = [];
    for (let bay = 0; bay < BAY_COUNT; bay++) {
      if (isParkingBay(bay) && !taken.has(bay)) free.push(bay);
    }
    // People prefer the rows nearest the store.
    return free.length > 0 ? free[Math.floor(this.rng() ** 2 * free.length)] : null;
  }
}

function isParkingBay(bay: number): boolean {
  const column = bay % CAR_PARK.baysPerRow;
  const { walkways, trolleyReturns, accessible } = CAR_PARK;
  if (column === walkways.entrance || column === walkways.exit) return false;
  if (bay < CAR_PARK.baysPerRow && accessible.some((each) => each === column)) return false;
  return !trolleyReturns.some((each) => each === column);
}

export function columnCentre(column: number): number {
  return CAR_PARK.firstBayX + (column + 0.5) * CAR_PARK.bayWidth;
}

function nearestReturn(x: number): number {
  return CAR_PARK.trolleyReturns
    .map(columnCentre)
    .reduce((best, each) => (Math.abs(each - x) < Math.abs(best - x) ? each : best));
}

function doorway({ x }: Point): Point {
  return { x: x + 0.7, y: MAP_HEIGHT + 0.2 };
}

const entranceDoor = (): Point => doorway(LAYOUT.entrance);
const exitDoor = (): Point => doorway(LAYOUT.exit);

function pathLength(route: readonly Point[]): number {
  return route
    .slice(1)
    .reduce((sum, to, i) => sum + Math.hypot(to.x - route[i].x, to.y - route[i].y), 0);
}

/** From a door to the kerb beside a waiting taxi. */
function taxiRoute(door: Point): Point[] {
  const { x, y } = CAR_PARK.taxiRank;
  return [door, { x: door.x, y: PATH_Y }, { x, y: PATH_Y }, { x, y: y - 1.6 }];
}

/** From the exit to the kerb beside the police car. */
function policeRoute(): Point[] {
  const door = exitDoor();
  const { x, y } = CAR_PARK.policeStop;
  return [door, { x: door.x, y: PATH_Y - 0.5 }, { x: x - 1, y: y - 1.3 }];
}

function rowOf(bay: number): (typeof CAR_PARK.rows)[number] {
  return CAR_PARK.rows[Math.floor(bay / CAR_PARK.baysPerRow)];
}

function bayCentre(bay: number): Point {
  if (bay === DOCK_BAY) {
    return { x: MAP_WIDTH + 0.3 + VEHICLE_LENGTH[VehicleKind.Lorry] / 2, y: DOCK_Y };
  }
  if (bay >= BAY_COUNT) {
    const { x, y, width, depth } = CAR_PARK.courierBays;
    return { x: x + (bay - BAY_COUNT + 0.5) * width, y: y + depth / 2 };
  }
  return {
    x: columnCentre(bay % CAR_PARK.baysPerRow),
    y: rowOf(bay).top + CAR_PARK.bayDepth / 2,
  };
}

/** Middle of the lane that a bay is reached from. */
function laneOf(bay: number): number {
  const lane = bay >= BAY_COUNT ? 0 : rowOf(bay).lane;
  return CAR_PARK.lanes[lane] + CAR_PARK.laneWidth / 2;
}

/** Everybody parks nose in, except that lorries back up to the dock. */
function bayHeading(bay: number): number {
  if (bay === DOCK_BAY || bay === POLICE_BAY) return 0;
  return laneOf(bay) < bayCentre(bay).y ? Math.PI / 2 : -Math.PI / 2;
}

/** From a door to the driver's door, by way of the crossing. The last stop but one is the boot. */
function routeFromStore(bay: number, walkway: number, door: Point): Point[] {
  const centre = bayCentre(bay);
  if (bay >= BAY_COUNT) {
    return [door, { x: door.x, y: PATH_Y }, { x: centre.x, y: PATH_Y }, centre];
  }
  const towardsLane = laneOf(bay) < centre.y ? -1 : 1;
  const edge = centre.y + towardsLane * (CAR_PARK.bayDepth / 2 + 0.5);
  const x = columnCentre(walkway) + ((bay % 3) - 1) * 0.5;
  return [
    door,
    { x, y: PATH_Y },
    { x, y: edge },
    { x: centre.x, y: edge },
    { x: centre.x + 1.15, y: centre.y },
  ];
}
