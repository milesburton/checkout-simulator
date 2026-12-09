import { OUTSIDE, POLICE, PROFILES } from '../data';
import { createRng, followPath, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import { DoorLine } from './carPark/DoorLine';
import { drive, driveOff, policeDriveOff } from './carPark/driving';
import {
  BAY_COUNT,
  BUS_DOOR,
  BUS_PATH,
  CAR_PARK,
  DOCK_BAY,
  DOCK_Y,
  FAR_LANE,
  NEAR_LANE,
  OFFICER_IDS,
  PATH_ENDS,
  PATH_Y,
  POLICE_BAY,
  ROAD_ENDS,
  SERVICE_X,
  SPACE_QUEUE,
  TAXI_DOOR,
  WAY_IN,
  WAY_OUT,
  bayCentre,
  bayHeading,
  doorway,
  entranceDoor,
  exitDoor,
  isParkingBay,
  laneOf,
  nearestReturn,
  pathLength,
  policeRoute,
  routeFromBay,
  routeFromStore,
  taxiRoute,
} from './carPark/layout';
import type { Arrival, Inbound, Load, Vehicle, Visitor, Walker } from './carPark/types';
import type { Conditions } from './conditions';
import { CustomerProfile, VehicleKind } from './types';
import type { Point } from './types';

export {
  CAR_PARK,
  MIDDLE_LANE,
  NEAR_LANE,
  ROAD_ENDS,
  VEHICLE_LENGTH,
  columnCentre,
} from './carPark/layout';
export type { Arrival, Load, Vehicle, Visitor, Walker } from './carPark/types';

/**
 * Everything outside: traffic, buses, taxis, lorries, parked cars, and people walking between their car or the
 * street and the doors. Nobody is in the store until they have got through all this, so traffic and a
 * full car park hold customers up or lose them. Where everything is lives in carPark/layout, and how
 * vehicles move in carPark/driving.
 */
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
  /** Anybody who arrives before the doors open lines up along the shop front. */
  readonly doorLine = new DoorLine();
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

  /** Set until the doors open: anybody who arrives lines up along the shop front. */
  set waitOutside(closed: boolean) {
    this.doorLine.closed = closed;
  }

  /** Most who were waiting outside at once. */
  get longestLine(): number {
    return this.doorLine.longest;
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
    this.doorLine.update(this.walkers, dt);
    const waiting = new Set(this.doorLine.waiting);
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
    for (const vehicle of moving) drive(vehicle, moving, this.walkers, dt);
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
        policeDriveOff(boards);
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
        driveOff(boards);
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
