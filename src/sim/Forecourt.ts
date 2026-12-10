import { ECONOMICS, FUEL, FUEL_CRISIS, OUTSIDE } from '../data';
import { createRng, randomExponential, randomRange } from '../utils';
import type { Rng } from '../utils';
import { CAR_PARK, MIDDLE_LANE, NEAR_LANE, ROAD_ENDS } from './CarPark';
import type { CarPark, Vehicle, Walker } from './CarPark';
import type { Leg } from './carPark/types';
import { VehicleKind } from './types';
import type { FuelStats, Point } from './types';

const F = CAR_PARK.forecourt;
/** Where the first in the queue waits, beside the kiosk, and where the line starts. */
const QUEUE_HEAD: Point = { x: F.waitX, y: F.waitHead };
const QUEUE_TAIL: Point = { x: F.waitX, y: CAR_PARK.road.top - 2.5 };
/** Just inside the way in. */
const GATE: Point = { x: F.entryX, y: CAR_PARK.road.top - 1 };
/** Where drivers can see whether the way in is open. */
const SIGHT_X = F.entryX - 15;
/** Long enough to mean "until told otherwise". */
const FOREVER = 1e9;
/** Below this, the tanks count as dry. */
const DREGS = 5;
/** Kiosk door, and where people wait to pay, nearest first. */
const KIOSK_DOOR: Point = { x: F.kiosk.right - 1.2, y: F.kiosk.bottom + 0.5 };
const KIOSK_QUEUE = Array.from({ length: 6 }, (_, i) => ({
  x: KIOSK_DOOR.x + 0.2 + i * 0.65,
  y: KIOSK_DOOR.y + 0.4 + (i % 2) * 0.15,
}));
/** Clear of the visitors to the store and of everybody else outside. */
const FIRST_ID = 700_000;

enum Stage {
  /** Driving to the forecourt, or queuing on it. */
  Coming,
  /** Told which pump, and driving to it. */
  ToPump,
  /** Out of the car and holding the nozzle. */
  Filling,
  /** At the kiosk, or tapping a card at the pump. */
  Paying,
  /** Walking back to the car and getting in. */
  Returning,
  /** Driving off the forecourt. */
  Leaving,
}

interface Pump {
  x: number;
  lane: number;
  /** The island this pump stands on, to one side of the car. */
  islandY: number;
  /** The nearer of the two pumps along a lane, which a car has to pass to reach the far one. */
  back: boolean;
  visit: Visit | null;
}

interface Visit {
  car: Vehicle;
  driver: Walker | null;
  stage: Stage;
  pump: Pump | null;
  litres: number;
  paysAtPump: boolean;
  /** Seconds left before giving up on getting here. */
  patience: number;
  /** Turned in, and queuing on the forecourt. */
  onSite: boolean;
}

/**
 * The petrol station in front of the car park. Drivers queue on the forecourt, beside the kiosk.
 * Before that queue would reach the road, staff put cones across the way in, and drivers carry on
 * past, so the road keeps moving. In a petrol crisis more drivers come, and the queue itself draws
 * more of them, while tankers are slow to arrive.
 */
export class Forecourt {
  served = 0;
  litres = 0;
  turnedAway = 0;
  /** Drivers who found the way in coned off, and carried on past. */
  closedOut = 0;
  /** Litres in the underground tanks, less what has already been promised to drivers at the pumps. */
  tank: number;
  readonly pumps: Pump[];

  private readonly rng: Rng;
  private visits: Visit[] = [];
  private nextDriver: number;
  private nextId = FIRST_ID;
  private tanker: { at: number; vehicle: Vehicle | null; left: number } | null = null;
  private clock = 0;
  private readonly crisis: boolean;
  private readonly limited: boolean;
  /** Whoever is at the kiosk counter now. */
  private readonly paying = new Set<Visit>();

  constructor(
    seed: number,
    private readonly carPark: CarPark,
    { crisis = false, limit = false }: { crisis?: boolean; limit?: boolean } = {},
  ) {
    this.rng = createRng(seed ^ 0x6a09e667);
    this.crisis = crisis;
    this.limited = limit;
    this.tank = FUEL.tankLitres * (crisis ? FUEL_CRISIS.openingFill : FUEL.openingFill);
    this.pumps = F.pumpLanes.flatMap((lane, i) =>
      F.pumpXs.map((x, along) => ({
        x,
        lane,
        islandY: F.islands[Math.floor(i / 2)],
        back: along === 1,
        visit: null,
      })),
    );
    this.nextDriver = this.driverGap();
  }

  get dry(): boolean {
    return this.tank < DREGS && !this.unloading;
  }

  /** Whether the tanker is standing at the fill point. */
  get unloading(): boolean {
    return this.tanker?.vehicle?.stopped === true;
  }

  /** Cars waiting for fuel on the road, or for room to get onto it. */
  get queue(): number {
    return this.visits.filter((visit) => visit.stage === Stage.Coming).length;
  }

  /** Cones across the way in: the tanks are dry, or there is no more room to queue. */
  get closed(): boolean {
    const onSite = this.visits.filter((visit) => visit.stage === Stage.Coming && visit.onSite);
    return this.dry || onSite.length >= FUEL.waitOnSite;
  }

  /** Drivers out of their cars, for drawing. */
  get drivers(): Walker[] {
    return this.visits.flatMap((visit) => (visit.driver ? [visit.driver] : []));
  }

  update(dt: number, clock: number): void {
    this.clock = clock;
    this.orderFuel();
    this.runTanker(dt);
    if (!this.dry && clock >= this.nextDriver) {
      this.addDriver();
      this.nextDriver = clock + this.driverGap();
    }
    if (this.dry) this.sendAway();
    for (const visit of this.visits) this.advance(visit, dt);
    this.moveUpKiosk();
    this.visits = this.visits.filter(
      (visit) => visit.stage !== Stage.Leaving || this.onSite(visit),
    );
  }

  stats(): FuelStats {
    const sales = this.litres * FUEL.pricePerLitre;
    const kiosk = (this.clock / 3600) * ECONOMICS.cashierPerHour;
    return {
      served: this.served,
      litres: this.litres,
      sales,
      profit: this.litres * FUEL.marginPerLitre - kiosk,
      queue: this.queue,
      turnedAway: this.turnedAway,
      closedOut: this.closedOut,
      closed: this.closed,
      tankFill: Math.max(0, this.tank) / FUEL.tankLitres,
      dry: this.dry,
      tankerDue: this.tanker !== null,
    };
  }

  /** The kiosk cashier's pay so far. */
  get wages(): number {
    return (this.clock / 3600) * ECONOMICS.cashierPerHour;
  }

  private driverGap(): number {
    let perHour: number = FUEL.driversPerHour;
    if (this.crisis) {
      const pull = Math.min(FUEL_CRISIS.most, 1 + FUEL_CRISIS.perQueued * this.queue);
      perHour *= FUEL_CRISIS.demand * pull;
    }
    return randomExponential(this.rng, 3600 / perHour);
  }

  private addDriver(): void {
    const car = this.carPark.newVehicle(VehicleKind.Car);
    Object.assign(car, { x: ROAD_ENDS.left + this.rng() * 10, y: NEAR_LANE, fuel: true });
    car.legs = [{ to: { x: F.entryX, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed }];
    this.carPark.enterRoad(car, this.clock);
    const [fewest, most] = this.crisis ? FUEL_CRISIS.litres : FUEL.litres;
    const wanted = randomRange(this.rng, fewest, most);
    const cap = this.limited ? FUEL.limitPounds / FUEL.pricePerLitre : Infinity;
    this.visits.push({
      car,
      driver: null,
      stage: Stage.Coming,
      pump: null,
      litres: Math.min(wanted, cap),
      paysAtPump: this.rng() < FUEL.payAtPump,
      patience: randomRange(
        this.rng,
        ...((this.crisis ? FUEL_CRISIS.patience : FUEL.patience) as readonly [number, number]),
      ),
      onSite: false,
    });
  }

  private advance(visit: Visit, dt: number): void {
    const { car } = visit;
    switch (visit.stage) {
      case Stage.Coming: {
        if (!visit.onSite) {
          visit.patience -= dt;
          if (visit.patience <= 0) this.giveUp(visit);
          else if (car.x >= SIGHT_X && Math.abs(car.y - NEAR_LANE) < 0.3) this.turnIn(visit);
          break;
        }
        const atHead = car.stopped && car.legs[0]?.to === QUEUE_HEAD;
        const pump = atHead ? this.freePump() : null;
        if (pump) this.sendToPump(visit, pump);
        break;
      }
      case Stage.ToPump:
        if (car.stopped) this.getOut(visit);
        break;
      case Stage.Filling:
        if (visit.driver?.steps.length === 0) this.pay(visit);
        break;
      case Stage.Paying: {
        const paid = visit.paysAtPump || this.paying.has(visit);
        if (paid && visit.driver?.steps.length === 0) {
          this.served++;
          this.litres += visit.litres;
          this.walkBack(visit);
        }
        break;
      }
      case Stage.Returning:
        if (visit.driver?.steps.length === 0) this.driveOff(visit);
        break;
      case Stage.Leaving:
        break;
    }
  }

  /** The far pump of an empty lane, or the near one behind a car that is still filling. */
  private freePump(): Pump | null {
    if (this.dry) return null;
    for (const far of this.pumps.filter((pump) => !pump.back)) {
      const near = this.pumps.find((pump) => pump.back && pump.lane === far.lane);
      if (!far.visit && !near?.visit) return far;
    }
    for (const near of this.pumps.filter((pump) => pump.back)) {
      const far = this.pumps.find((pump) => !pump.back && pump.lane === near.lane);
      const stays = far?.visit && far.visit.stage !== Stage.Leaving;
      if (!near.visit && stays) return near;
    }
    return null;
  }

  /** In to queue on the forecourt, or on past if the way in is coned off. */
  private turnIn(visit: Visit): void {
    const { car } = visit;
    if (this.closed) {
      this.closedOut++;
      this.leave(visit, [{ to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed }]);
      return;
    }
    visit.onSite = true;
    car.legs = [
      { to: { x: F.entryX, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: GATE, speed: OUTSIDE.laneSpeed },
      { to: QUEUE_TAIL, speed: OUTSIDE.laneSpeed },
      { to: QUEUE_HEAD, speed: OUTSIDE.laneSpeed, wait: FOREVER },
    ];
  }

  private sendToPump(visit: Visit, pump: Pump): void {
    const { car } = visit;
    visit.litres = Math.min(visit.litres, this.tank);
    this.tank -= visit.litres;
    pump.visit = visit;
    visit.pump = pump;
    visit.stage = Stage.ToPump;
    car.stopped = false;
    car.legs = [
      { to: { x: F.entryX, y: pump.lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: pump.x, y: pump.lane }, speed: OUTSIDE.laneSpeed, wait: FOREVER },
    ];
  }

  private getOut(visit: Visit): void {
    const pump = visit.pump;
    if (!pump) return;
    const side = Math.sign(pump.islandY - pump.lane);
    const door = { x: pump.x + 0.4, y: pump.lane + side * 1.1 };
    const nozzle = { x: pump.x - 0.6, y: pump.islandY - side * 0.7 };
    const driver: Walker = {
      id: this.nextId++,
      profile: null,
      isThief: false,
      isOfficer: false,
      isMedic: false,
      isPatient: false,
      isMotorist: true,
      position: door,
      load: { items: 0 },
      speed: 1.3,
      steps: [{ wait: FUEL.doorSeconds / 2 }, { to: nozzle }, { wait: visit.litres / FUEL.flow }],
      boards: visit.car,
      gettingIn: false,
      waitsForBus: false,
      inbound: null,
    };
    visit.driver = driver;
    visit.stage = Stage.Filling;
    this.carPark.walkers.push(driver);
  }

  private pay(visit: Visit): void {
    const { driver } = visit;
    if (!driver) return;
    visit.stage = Stage.Paying;
    if (visit.paysAtPump) {
      driver.steps = [{ wait: randomRange(this.rng, ...FUEL.payAtPumpSeconds) }];
      return;
    }
    const place = this.kioskQueue().indexOf(visit);
    driver.steps = [{ to: KIOSK_QUEUE[Math.min(place, KIOSK_QUEUE.length - 1)] }];
  }

  /** Everybody paying at the kiosk, in the order they got there. */
  private kioskQueue(): Visit[] {
    return this.visits.filter((visit) => visit.stage === Stage.Paying && !visit.paysAtPump);
  }

  /** The person at the front pays; everybody behind shuffles up as the line moves. */
  private moveUpKiosk(): void {
    const line = this.kioskQueue();
    line.forEach((visit, place) => {
      const driver = visit.driver;
      if (!driver || driver.steps.length > 0) return;
      if (place === 0 && !this.paying.has(visit)) {
        this.paying.add(visit);
        driver.steps = [{ to: KIOSK_DOOR }, { wait: randomRange(this.rng, ...FUEL.kioskSeconds) }];
        return;
      }
      const slot = KIOSK_QUEUE[Math.min(place, KIOSK_QUEUE.length - 1)];
      const there = Math.hypot(driver.position.x - slot.x, driver.position.y - slot.y) < 0.05;
      if (place > 0 && !there) driver.steps = [{ to: slot }];
    });
  }

  private walkBack(visit: Visit): void {
    const { driver, pump } = visit;
    this.paying.delete(visit);
    if (!driver || !pump) return;
    const side = Math.sign(pump.islandY - pump.lane);
    visit.stage = Stage.Returning;
    driver.steps = [
      { to: { x: pump.x + 0.4, y: pump.lane + side * 1.1 } },
      { wait: FUEL.doorSeconds / 2 },
    ];
  }

  private driveOff(visit: Visit): void {
    const { car, pump, driver } = visit;
    this.carPark.walkers = this.carPark.walkers.filter((each) => each !== driver);
    visit.driver = null;
    visit.stage = Stage.Leaving;
    car.stopped = false;
    car.legs = [
      { to: { x: F.exitX, y: pump?.lane ?? NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: F.exitX, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
  }

  /** Still on the forecourt. Once back on the road they are ordinary traffic. */
  private onSite(visit: Visit): boolean {
    const { car, pump } = visit;
    const out = car.y >= NEAR_LANE - 0.01;
    if (out) {
      car.fuel = false;
      if (pump) pump.visit = null;
    }
    return !out;
  }

  private giveUp(visit: Visit): void {
    this.turnedAway++;
    // Anybody already on the forecourt goes back out the way they came in.
    const back = visit.onSite ? [QUEUE_TAIL, GATE, { x: F.entryX, y: NEAR_LANE }] : [];
    this.leave(visit, [
      ...back.map((to) => ({ to, speed: OUTSIDE.laneSpeed })),
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ]);
  }

  /** They are now ordinary traffic, and pass the forecourt like anybody else. */
  private leave(visit: Visit, legs: Leg[]): void {
    const { car } = visit;
    visit.stage = Stage.Leaving;
    car.fuel = false;
    car.stopped = false;
    car.legs = legs;
    if (this.carPark.offRoad.includes(car)) this.carPark.remove(car);
    this.visits = this.visits.filter((each) => each !== visit);
  }

  /** Nothing left to sell: everybody still waiting goes elsewhere. */
  private sendAway(): void {
    for (const visit of this.visits.filter((each) => each.stage === Stage.Coming)) {
      this.giveUp(visit);
    }
  }

  private orderFuel(): void {
    if (this.tanker || this.tank / FUEL.tankLitres >= FUEL.reorderBelow) return;
    const range: readonly [number, number] = this.crisis
      ? FUEL_CRISIS.tankerDelay
      : FUEL.tankerDelay;
    const delay = randomRange(this.rng, ...range);
    this.tanker = { at: this.clock + delay, vehicle: null, left: FUEL.tankerLitres };
  }

  private runTanker(dt: number): void {
    const { tanker } = this;
    if (!tanker) return;
    const stop = F.tankerStop;
    if (!tanker.vehicle && this.clock >= tanker.at) {
      const vehicle = this.carPark.newVehicle(VehicleKind.Tanker);
      // Down the middle of the road, past the queue, which lets it in.
      Object.assign(vehicle, { x: ROAD_ENDS.left, y: MIDDLE_LANE, pushing: 14 });
      vehicle.legs = [
        { to: { x: F.entryX - 6, y: MIDDLE_LANE }, speed: OUTSIDE.roadSpeed },
        { to: { x: F.entryX, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
        { to: { x: F.entryX, y: stop.y }, speed: OUTSIDE.laneSpeed },
        { to: stop, speed: OUTSIDE.laneSpeed, wait: FUEL.tankerLitres / FUEL.unloadPerSecond },
        { to: { x: F.exitX, y: stop.y }, speed: OUTSIDE.laneSpeed },
        { to: { x: F.exitX, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
        { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      ];
      tanker.vehicle = vehicle;
      this.carPark.vehicles.push(vehicle);
    }
    const vehicle = tanker.vehicle;
    if (!vehicle) return;
    if (vehicle.stopped && tanker.left > 0) {
      const litres = Math.min(tanker.left, FUEL.unloadPerSecond * dt);
      tanker.left -= litres;
      this.tank = Math.min(FUEL.tankLitres, this.tank + litres);
    }
    // Gone once it is back on the road with nothing left to deliver.
    if (tanker.left <= 0 && !vehicle.stopped && vehicle.y >= NEAR_LANE - 0.01) this.tanker = null;
  }
}
