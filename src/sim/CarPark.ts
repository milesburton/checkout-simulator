import { MAP_HEIGHT, MAP_WIDTH, OUTSIDE, POLICE, PROFILES, TRADING } from '../data';
import { LAYOUT } from '../tileMap';
import { createRng, followPath, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import type { Conditions } from './conditions';
import { CustomerProfile, VehicleKind } from './types';
import type { Point } from './types';

/**
 * Everything outside: traffic, buses, taxis, lorries, parked cars, and people walking between their car or the
 * street and the doors. Nobody is in the store until they have got through all this, so traffic and a
 * full car park hold customers up or lose them. Positions are in tiles, with whole numbers at tile
 * corners.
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
  busStop: { x: -27, y: MAP_HEIGHT + 45.8 },
  /** Just ahead of where the bus stops, so that its front door opens beside the queue. */
  busShelter: { x: -24, y: MAP_HEIGHT + 40.9 },
  /** Yard beside the stockroom, and the road that leads to it. */
  yard: { left: MAP_WIDTH, right: MAP_WIDTH + 21, top: 9, bottom: 20 },
  serviceRoad: { left: MAP_WIDTH + 13, right: MAP_WIDTH + 19 },
  /** The public road in front of everything. */
  road: { top: MAP_HEIGHT + 44, bottom: MAP_HEIGHT + 51 },
  /**
   * The petrol station, before the turning into the car park, so its queue holds up everybody
   * coming to the store. Cars drive in on the left and out on the right.
   */
  forecourt: {
    left: -69,
    right: -37,
    top: MAP_HEIGHT + 21,
    entryX: -60,
    exitX: -40,
    /** Where the first car in the queue waits on the road. */
    queueX: -64,
    /** Lanes beside the pump islands, and the two pumps along each. The far one fills first. */
    pumpLanes: [MAP_HEIGHT + 29, MAP_HEIGHT + 33.5, MAP_HEIGHT + 36, MAP_HEIGHT + 40.5],
    pumpXs: [-46, -53],
    islands: [MAP_HEIGHT + 31.25, MAP_HEIGHT + 38.25],
    kiosk: { left: -67, right: -62, top: MAP_HEIGHT + 22, bottom: MAP_HEIGHT + 26.5 },
    tankerStop: { x: -45, y: MAP_HEIGHT + 25.2 },
  },
} as const;

const BAY_COUNT = CAR_PARK.rows.length * CAR_PARK.baysPerRow;
const WAY_IN = LEFT + 2.5;
const WAY_OUT = RIGHT - 2.5;
export const NEAR_LANE = CAR_PARK.road.top + 1.8;
const FAR_LANE = CAR_PARK.road.bottom - 1.8;
/** Between the two lanes, for overtaking and for the police. */
export const MIDDLE_LANE = (NEAR_LANE + FAR_LANE) / 2;
/** Where vehicles and pedestrians appear and disappear, well out of sight. */
export const ROAD_ENDS = { left: -110, right: 170 };
const PATH_ENDS = { left: -60, right: 110 };
/** Line people walk along in front of the store. */
const PATH_Y = MAP_HEIGHT + 2.4;

/** Where drivers stop if the car park is full, with everybody behind them held up too. */
const SPACE_QUEUE: Point = { x: WAY_IN - 5, y: NEAR_LANE };
/** Footpath from the bus stop, beside the car park. */
const BUS_PATH = { x: LEFT - 2, y: CAR_PARK.road.top - 0.9 };
/** Pavement beside the front door of a bus at the stop, and beside the back door of a taxi. */
const BUS_DOOR: Point = { x: CAR_PARK.busStop.x + 3.5, y: CAR_PARK.road.top + 0.3 };
const TAXI_DOOR: Point = { x: CAR_PARK.taxiRank.x - 0.6, y: CAR_PARK.taxiRank.y - 1.1 };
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
  [VehicleKind.Tanker]: 10,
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

type Step = { to: Point } | { wait: number } | { load: Load };

export interface Walker {
  id: number;
  profile: CustomerProfile | null;
  isThief: boolean;
  isOfficer: boolean;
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

interface Inbound {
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

export class CarPark {
  vehicles: Vehicle[] = [];
  walkers: Walker[] = [];

  /** Drivers who have parked, the seconds they were held up, and those who gave up. */
  parked = 0;
  delaySeconds = 0;
  turnedAway = 0;
  /** People who have gone home by bus and by taxi. */
  tookBus = 0;
  tookTaxi = 0;
  /** Set until the doors open: anybody who arrives lines up along the shop front. */
  waitOutside = false;
  /** People waiting outside for the doors to open, first in line first. */
  readonly outsideLine: Walker[] = [];
  /** Most who were waiting at once. */
  longestLine = 0;

  private letInIn = 0;
  /** Those let in from the line, on their way through the door. */
  private readonly letIn = new WeakSet<Walker>();
  private readonly rng: Rng;
  private atDoor: Arrival[] = [];
  private lost: number[] = [];
  private inbound: Inbound[] = [];
  /** Vehicles that come into view later on. */
  private scheduled: { at: number; vehicle: Vehicle }[] = [];
  /** Visitors who came by bus or taxi, and so go home the same way. */
  private readonly rides = new Map<number, VehicleKind>();
  /** Seconds until the door of the bus at the stop is free, and how long it has been open. */
  private busDoor = { busy: 0, open: 0 };
  /** When somebody last got into each vehicle. */
  private readonly lastAboard = new WeakMap<Vehicle, number>();
  private nextBus: number = OUTSIDE.firstBus;
  private lorry: Vehicle | null = null;
  private police: { at: number; car: Vehicle | null; gotOut: boolean } | null = null;
  private clock = 0;
  private nextId = 0;
  private untilPasser = 2;

  constructor(
    private readonly seed: number,
    /** Replaced when the weather changes. */
    public conditions: Conditions,
  ) {
    this.rng = createRng(seed ^ 0x2c1b3c6d);
    // Staff, and people visiting other shops.
    for (let bay = 0; bay < BAY_COUNT; bay++) {
      if (isParkingBay(bay) && this.rng() < OUTSIDE.parkedAllDay) {
        this.park(this.createVehicle(VehicleKind.Car), bay);
      }
    }
  }

  /** A vehicle of this kind, not yet anywhere. */
  newVehicle(kind: VehicleKind): Vehicle {
    return this.createVehicle(kind);
  }

  /** Brings a vehicle onto the road at `at`, once there is room for it. */
  enterRoad(vehicle: Vehicle, at: number): void {
    this.scheduled.push({ at, vehicle });
  }

  /** Vehicles due on the road that cannot get on it yet, or have not been seen. */
  get offRoad(): readonly Vehicle[] {
    return this.scheduled.map(({ vehicle }) => vehicle);
  }

  /** Takes a vehicle off the road, or out of the line of those waiting to get on it. */
  remove(vehicle: Vehicle): void {
    this.vehicles = this.vehicles.filter((each) => each !== vehicle);
    this.scheduled = this.scheduled.filter((each) => each.vehicle !== vehicle);
  }

  /** Plans somebody's journey. Called before they need to set off, except when the store opens. */
  expect(visitor: Visitor, clock: number): void {
    // Their own generator, so how somebody travels does not depend on what happens in the store.
    const rng = createRng(this.seed ^ Math.imul(visitor.id, 0x85ebca6b));
    const kind = this.travelsBy(visitor, rng);
    const pace = this.paceOf(visitor.profile, rng);
    const early = visitor.at - clock >= OUTSIDE.drive;
    const inTime = (route: readonly Point[]): number => visitor.at - pathLength(route) / pace;
    if (kind === VehicleKind.Taxi && early) {
      const taxi = this.callTaxi(visitor.at - OUTSIDE.drive);
      taxi.aboard = 1;
      this.rides.set(visitor.id, VehicleKind.Taxi);
      const route = [...taxiRoute(entranceDoor()), TAXI_DOOR].reverse();
      this.inbound.push({ visitor, vehicle: taxi, route, from: 0, pace });
      return;
    }
    if (kind === null || kind === VehicleKind.Taxi) {
      const bus = this.busFor(visitor, pace);
      if (bus) this.rides.set(visitor.id, VehicleKind.Bus);
      const route = bus?.route ?? this.streetRoute(entranceDoor(), rng);
      this.inbound.push(bus ?? { visitor, vehicle: null, route, from: inTime(route), pace });
      return;
    }
    const vehicle = this.createVehicle(kind);
    vehicle.owner = visitor.id;
    const bay = early ? null : this.freeBay(kind);
    if (bay !== null) {
      // Only at the start of a run: they were parked before the store opened.
      this.park(vehicle, bay);
      const route = routeFromBay(bay);
      this.inbound.push({ visitor, vehicle, route, from: inTime(route), pace });
      return;
    }
    Object.assign(vehicle, { x: ROAD_ENDS.left + rng() * 15, y: NEAR_LANE });
    vehicle.searching = randomRange(rng, ...OUTSIDE.spacePatience);
    // They join the queue for the car park, and only stop if there is no space by the time they reach it.
    vehicle.legs = [{ to: SPACE_QUEUE, speed: OUTSIDE.roadSpeed, wait: 0 }];
    vehicle.holding = true;
    this.scheduled.push({ at: visitor.at - OUTSIDE.drive, vehicle });
    this.inbound.push({ visitor, vehicle, route: [], from: 0, pace });
  }

  /** Everybody who has reached the entrance since the last call. */
  takeArrivals(): Arrival[] {
    const arrivals = this.atDoor;
    this.atDoor = [];
    return arrivals;
  }

  /** Visitors who have given up since the last call, because there was nowhere to park. */
  takeLost(): number[] {
    const { lost } = this;
    this.lost = [];
    return lost;
  }

  get waitingForSpace(): number {
    return this.vehicles.filter((each) => each.searching !== null && each.stopped).length;
  }

  /** They have come out again: back to their vehicle, or off down the pavement. */
  left(visitor: Omit<Visitor, 'at'>, load: Load): void {
    const isCourier = visitor.profile === null;
    const door = isCourier ? entranceDoor() : exitDoor();
    const vehicle = this.vehicles.find((each) => each.owner === visitor.id) ?? null;
    const walker = this.createWalker(visitor, door, load);
    if (vehicle === null || vehicle.bay === null) {
      const cameBy = this.rides.get(visitor.id);
      this.rides.delete(visitor.id);
      const { wetRides } = OUTSIDE;
      const keenness = this.conditions.wetFloor ? wetRides : 1;
      const roll = isCourier || load.trolley ? Infinity : this.rng() / keenness;
      let route = [...this.streetRoute(door)].reverse();
      const byTaxi = cameBy ? cameBy === VehicleKind.Taxi : roll < OUTSIDE.taxi;
      if (byTaxi) {
        walker.boards = this.callTaxi(this.clock);
        route = taxiRoute(door);
      } else if (cameBy === VehicleKind.Bus || roll < OUTSIDE.taxi + OUTSIDE.busHome) {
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

  /** Traffic can make it late. */
  get lorryIsIn(): boolean {
    return this.lorry?.legs.length === 0;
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
    this.scheduled = this.scheduled.filter(({ at, vehicle }) => {
      if (at > clock) return true;
      const tailback = this.vehicles.some(
        (each) => Math.abs(each.y - vehicle.y) < 1 && Math.abs(each.x - vehicle.x) < 6,
      );
      if (!tailback) {
        this.vehicles.push(vehicle);
        return false;
      }
      // The queue reaches back further than anybody can see.
      vehicle.held += dt;
      return !this.losesPatience(vehicle, dt);
    });
    this.untilPasser -= dt;
    if (this.untilPasser <= 0) {
      this.untilPasser = randomRange(this.rng, ...OUTSIDE.passers);
      this.addPasser();
    }
    this.findSpaces(dt);
    this.setOffWalking(clock);
    for (const walker of this.walkers) this.walk(walker, dt);
    this.manageLineOutside(dt);
    const waiting = new Set(this.outsideLine);
    for (const walker of this.walkers) {
      const { id, steps, inbound } = walker;
      if (inbound && steps.length === 0 && !waiting.has(walker)) {
        this.atDoor.push({ id, delay: inbound.delay });
      }
    }
    this.walkers = this.walkers.filter(
      (each) =>
        each.steps.length > 0 || each.boards !== null || each.waitsForBus || waiting.has(each),
    );
    this.loadBus(dt);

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
      // Down the middle of the road, past whatever is queuing.
      const middle = (NEAR_LANE + FAR_LANE) / 2;
      Object.assign(car, { x: ROAD_ENDS.left, y: middle, bay: POLICE_BAY });
      car.legs = [
        { to: { x: WAY_IN, y: middle }, speed: OUTSIDE.policeSpeed },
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

  /** Gives spaces to whoever has been looking longest. Some drivers give up. */
  private findSpaces(dt: number): void {
    let full = false;
    for (const car of this.vehicles) {
      if (car.searching === null) continue;
      const isNear = car.x > SPACE_QUEUE.x - 20;
      const bay = isNear && !full ? this.freeBay(car.kind) : null;
      if (isNear && bay === null) full = true;
      const queuing = car.stopped || car.waited > 0;
      if (bay !== null) {
        const spot = bayCentre(bay);
        const lane = laneOf(bay);
        Object.assign(car, { bay, searching: null, holding: false, stopped: false });
        car.legs = [
          { to: { x: WAY_IN, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
          { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
          { to: { x: spot.x, y: lane }, speed: OUTSIDE.laneSpeed },
          { to: spot, speed: OUTSIDE.parkingSpeed },
        ];
      } else if (queuing && this.losesPatience(car, dt)) {
        // Turns round and goes back the way they came.
        Object.assign(car, { holding: false, stopped: false, pushing: 4 });
        car.legs = [
          { to: { x: car.x + 2, y: FAR_LANE }, speed: OUTSIDE.laneSpeed },
          { to: { x: ROAD_ENDS.left, y: FAR_LANE }, speed: OUTSIDE.roadSpeed },
        ];
      }
    }
  }

  /** Counts down to a driver giving up on this store. Returns true when they do. */
  private losesPatience(car: Vehicle, dt: number): boolean {
    if (car.searching === null) return false;
    car.searching -= dt;
    if (car.searching > 0) return false;
    car.searching = null;
    this.inbound = this.inbound.filter(({ visitor }) => visitor.id !== car.owner);
    this.turnedAway++;
    if (car.owner !== null) this.lost.push(car.owner);
    car.owner = null;
    return true;
  }

  /**
   * Before opening, anybody reaching the door joins a line along the shop front. Once the doors open
   * they are let in one at a time, and everybody behind shuffles up.
   */
  private manageLineOutside(dt: number): void {
    const line = this.outsideLine;
    // Latecomers join the back while the line is still going in.
    if (this.waitOutside || line.length > 0) {
      const joined = new Set(line);
      for (const walker of this.walkers) {
        const atDoor = walker.inbound && walker.steps.length === 0;
        if (!atDoor || joined.has(walker) || this.letIn.has(walker)) continue;
        walker.steps = [{ to: lineSpot(line.length) }];
        line.push(walker);
      }
      this.longestLine = Math.max(this.longestLine, line.length);
    }
    if (this.waitOutside || line.length === 0) return;
    this.letInIn -= dt;
    if (this.letInIn > 0) return;
    this.letInIn = TRADING.letIn;
    const next = line.shift();
    if (next) {
      this.letIn.add(next);
      next.steps = [{ to: entranceDoor() }];
    }
    line.forEach((walker, place) => {
      walker.steps = [{ to: lineSpot(place) }];
    });
  }

  private runBuses(): void {
    // Time for a bus to get from the end of the road to its stop.
    const lead = (CAR_PARK.busStop.x - ROAD_ENDS.left) / OUTSIDE.roadSpeed;
    if (this.clock < this.nextBus - lead) return;
    this.nextBus += OUTSIDE.busEvery;
    const bus = this.createVehicle(VehicleKind.Bus);
    const due = this.nextBus - OUTSIDE.busEvery;
    const forHere = this.inbound.filter((each) => each.onBus && Math.abs(each.from - due) < 1);
    Object.assign(bus, {
      x: ROAD_ENDS.left,
      y: NEAR_LANE,
      aboard: randomInt(this.rng, ...OUTSIDE.busPassengers) + forHere.length,
    });
    const wait = randomRange(this.rng, ...OUTSIDE.busStop);
    bus.legs = [
      { to: CAR_PARK.busStop, speed: OUTSIDE.roadSpeed, wait },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
    this.vehicles.push(bus);
  }

  /** One at a time through the front door: first whoever gets off, then whoever is waiting. */
  private loadBus(dt: number): void {
    const bus = this.vehicles.find((each) => each.kind === VehicleKind.Bus && each.stopped);
    const door = this.busDoor;
    if (!bus) {
      Object.assign(door, { busy: 0, open: 0 });
      return;
    }
    door.open += dt;
    door.busy = Math.max(0, door.busy - dt);
    const off = this.inbound.filter((each) => each.onBus && each.from <= this.clock);
    const queue =
      door.open > OUTSIDE.busLongest
        ? []
        : this.walkers.filter((each) => each.waitsForBus && each.steps.length === 0);
    if (door.busy === 0 && off.length > 0) {
      const [next] = off;
      door.busy = OUTSIDE.getOff;
      bus.aboard = Math.max(0, bus.aboard - 1);
      this.inbound = this.inbound.filter((each) => each !== next);
      this.walkIn(next, [BUS_DOOR, ...next.route], this.clock - next.from);
    } else if (door.busy === 0 && queue.length > 0) {
      const next = queue.reduce((a, b) => (b.position.x < a.position.x ? b : a));
      door.busy = OUTSIDE.getOn;
      next.waitsForBus = false;
      next.boards = bus;
      next.gettingIn = true;
      next.steps = [{ to: { x: BUS_DOOR.x, y: BUS_PATH.y } }, { to: BUS_DOOR }, { wait: 1 }];
    }
    // Nobody is left with one foot on the step.
    bus.holding =
      off.length > 0 || queue.length > 0 || this.walkers.some((each) => each.boards === bus);
  }

  /** Puts somebody on a bus, if one stops at the right time for them. */
  private busFor(visitor: Visitor, pace: number): Inbound | null {
    if (visitor.profile === null) return null;
    const route = this.busRoute(entranceDoor()).reverse();
    const walk = pathLength(route) / pace;
    const since = (visitor.at - OUTSIDE.firstBus) % OUTSIDE.busEvery;
    if (since < walk || since > walk + 40) return null;
    return { visitor, route, vehicle: null, from: visitor.at - since, onBus: true, pace };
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
      { x: CAR_PARK.busShelter.x + 0.5 + this.rng() * 6, y: BUS_PATH.y - this.rng() * 0.8 },
    ];
  }

  /** People get out once they have parked or their taxi has stopped. Buses are in loadBus. */
  private setOffWalking(clock: number): void {
    this.inbound = this.inbound.filter((each) => {
      const { route, vehicle, from, onBus } = each;
      if (clock < from || onBus) return true;
      let way = route;
      if (vehicle?.kind === VehicleKind.Taxi) {
        if (!vehicle.stopped) return true;
        vehicle.holding = false;
        vehicle.aboard = 0;
      } else if (vehicle) {
        if (vehicle.bay === null || vehicle.legs.length > 0) return true;
        way = routeFromBay(vehicle.bay);
        this.parked++;
        this.delaySeconds += vehicle.held;
      }
      this.walkIn(each, way, vehicle?.held ?? 0);
      return false;
    });
  }

  private walkIn({ visitor, pace }: Inbound, way: readonly Point[], delay: number): void {
    const walker = this.createWalker(visitor, way[0], { items: 0 });
    walker.speed = pace;
    walker.steps = way.slice(1).map((to) => ({ to }));
    walker.inbound = { delay };
    this.walkers.push(walker);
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
      if (boards?.kind === VehicleKind.Taxi && !walker.gettingIn) {
        if (!boards.stopped) return;
        walker.gettingIn = true;
        walker.steps = [{ to: TAXI_DOOR }, { wait: OUTSIDE.taxiDoor }];
      } else if (boards && walker.gettingIn) {
        // One at a time up the step: anybody else at the door waits a moment.
        if (this.lastAboard.get(boards) === this.clock) return;
        this.lastAboard.set(boards, this.clock);
        boards.aboard++;
        walker.boards = null;
        if (boards.kind === VehicleKind.Bus) {
          this.tookBus++;
        } else {
          this.tookTaxi++;
          boards.holding = false;
        }
      } else if (boards?.legs.length === 0) {
        this.driveOff(boards);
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
      if (vehicle.searching !== null) vehicle.held += dt;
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
      // Everybody makes way for the police.
      const yields = vehicle.pushing === 0 && vehicle.kind !== VehicleKind.Police;
      const blocker = yields ? this.blockerOf(vehicle, ux, uy, moving) : null;
      if (blocker) {
        vehicle.waited += dt;
        vehicle.held += dt;
        if (blocker !== 'person' && blocker.fuel && this.overtake(vehicle, ux)) return;
        // Nobody waits for ever, so vehicles can never block each other for good. Queues are different.
        const queues = vehicle.searching !== null || vehicle.fuel;
        if (vehicle.waited > OUTSIDE.patience && !queues)
          Object.assign(vehicle, { pushing: 3, waited: 0 });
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

  /**
   * Somebody stuck behind the queue for fuel pulls out and passes it down the middle of the road.
   * Returns true if they do.
   */
  private overtake(vehicle: Vehicle, ux: number): boolean {
    const { queueX, entryX } = CAR_PARK.forecourt;
    const onNearLane = Math.abs(vehicle.y - NEAR_LANE) < 0.3 && ux > 0.9;
    if (vehicle.fuel || !onNearLane || vehicle.x > queueX) return false;
    if (vehicle.waited < OUTSIDE.overtakeAfter) return false;
    vehicle.legs.unshift(
      { to: { x: vehicle.x + 2.5, y: MIDDLE_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: entryX + 4, y: MIDDLE_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: entryX + 7, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
    );
    // Until they are clear of the car in front.
    Object.assign(vehicle, { pushing: 1, waited: 0 });
    return true;
  }

  /** The vehicle, or somebody on foot, close in front: null if the way is clear. */
  private blockerOf(
    self: Vehicle,
    ux: number,
    uy: number,
    moving: readonly Vehicle[],
  ): Vehicle | 'person' | null {
    const isAhead = (other: Point, gap: number, width: number): boolean => {
      const rx = other.x - self.x;
      const ry = other.y - self.y;
      const ahead = rx * ux + ry * uy;
      return ahead > 0 && ahead < gap && Math.abs(rx * uy - ry * ux) < width;
    };
    const vehicleAhead = moving.find((other) => {
      const gap = (VEHICLE_LENGTH[self.kind] + VEHICLE_LENGTH[other.kind]) / 2 + OUTSIDE.gap;
      if (other === self || !isAhead(other, gap, 1.7)) return false;
      if (other.stopped) return true;
      const { to } = other.legs[0] ?? { to: other };
      const towardsMe =
        (to.x - other.x) * (self.x - other.x) + (to.y - other.y) * (self.y - other.y) > 0;
      // If two face each other, the one that has been around longer goes first.
      return !towardsMe || other.id < self.id;
    });
    if (vehicleAhead) return vehicleAhead;
    // Parking is slow enough to steer round people.
    if (self.legs[0].speed === OUTSIDE.parkingSpeed) return null;
    const person = this.walkers.some(({ position }) =>
      isAhead(position, VEHICLE_LENGTH[self.kind] / 2 + OUTSIDE.yieldGap, 1.2),
    );
    return person ? 'person' : null;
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

  private travelsBy({ profile, vehicle }: Visitor, rng: Rng): VehicleKind | null {
    if (profile === null) return vehicle ?? null;
    const roll = rng();
    const drives = Math.min(1, OUTSIDE.drives[profile] * this.conditions.driving);
    if (roll < drives || profile === CustomerProfile.Bulk) return VehicleKind.Car;
    return roll < drives + (1 - drives) * OUTSIDE.taxi ? VehicleKind.Taxi : null;
  }

  /** From out of sight to a door, along the pavement. */
  private streetRoute(door: Point, rng = this.rng): Point[] {
    const x = rng() < 0.6 ? PATH_ENDS.left : PATH_ENDS.right;
    const y = PATH_Y + rng() * 0.4;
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
      aboard: 0,
      held: 0,
      searching: null,
      fuel: false,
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
      isMotorist: false,
      position: { ...from },
      load,
      speed: this.paceOf(profile),
      steps: [],
      boards: null,
      gettingIn: false,
      waitsForBus: false,
      inbound: null,
    };
  }

  private paceOf(profile: CustomerProfile | null, rng = this.rng): number {
    const { walking, hurry } = this.conditions;
    const range = profile === null ? OUTSIDE.courierSpeed : PROFILES[profile].speed;
    return randomRange(rng, ...range) * walking * hurry;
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

/** Where the nth person waits for the doors to open: along the shop front, away from the entrance. */
function lineSpot(place: number): Point {
  const perRow = 16;
  const door = entranceDoor();
  return {
    x: door.x + 0.9 * (1 + (place % perRow)),
    y: MAP_HEIGHT + 0.8 + Math.floor(place / perRow) * 1.1,
  };
}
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

function routeFromBay(bay: number): Point[] {
  return routeFromStore(bay, CAR_PARK.walkways.entrance, entranceDoor()).reverse();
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
