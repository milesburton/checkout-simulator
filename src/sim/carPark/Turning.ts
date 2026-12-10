import { OUTSIDE, TRAFFIC } from '../../data';
import { createRng, randomRange } from '../../utils';
import type { Rng } from '../../utils';
import { VehicleKind } from '../types';
import type { Point } from '../types';
import {
  CAR_PARK,
  FAR_LANE,
  NEAR_LANE,
  ROAD_ENDS,
  SPACE_QUEUE,
  WAY_IN,
  WAY_OUT,
  bayCentre,
  laneOf,
} from './layout';
import { MarshalPost } from './Marshals';
import type { Marshals } from './Marshals';
import type { Leg, Parking, Vehicle } from './types';

/** Long enough to mean "until told otherwise". */
const FOREVER = 1e9;
/** How far before the turning drivers can read the sign, in tiles. */
const SIGHT = 20;
const WAIT = CAR_PARK.waitInside;
const LANE_2 = CAR_PARK.lanes[2] + CAR_PARK.laneWidth / 2;

/**
 * The turning into the car park. Drivers who reach it are given a space if there is one, or wait for
 * one just inside the entrance, off the road. When there is no room even for that, the 'Car park full'
 * sign is lit and they drive on past, lost to the store. Unless a marshal is standing there, a few
 * turn in anyway and wait at the turning on the road, and everybody behind has to go round them.
 */
export class Turning {
  /** Drivers who saw the sign and drove on past. */
  drovePast = 0;
  /** Seconds from the turning to a bay, and how many have parked after turning in. */
  parkingSeconds = 0;
  parkedHere = 0;
  /** Waiting for a space just inside the entrance, first in line first. */
  readonly inside: Vehicle[] = [];
  /** Somebody who turned in anyway, and is waiting on the road. */
  private atTurning: Vehicle | null = null;
  /** Seconds until the driver at the front of those inside notices a free space. */
  private noticing: number | null = null;
  /** When each driver reached the turning. */
  private readonly reached = new WeakMap<Vehicle, number>();
  private readonly rng: Rng;

  constructor(
    seed: number,
    private readonly parking: Parking,
    readonly marshals: Marshals,
  ) {
    this.rng = createRng(seed ^ 0x5be0cd19);
  }

  /** The sign at the turning: lit when there is no room left to wait inside. */
  get full(): boolean {
    // Somebody given a space may still be standing there, unable to get into the way in.
    const pulling = this.parking.vehicles.filter(
      (car) =>
        !this.inside.includes(car) &&
        Math.abs(car.x - WAIT.x) < 0.3 &&
        car.y > WAIT.head - 3 &&
        car.y < CAR_PARK.road.top,
    );
    return this.inside.length + pulling.length >= TRAFFIC.waitInside;
  }

  update(dt: number): void {
    this.marshals.update(dt);
    this.admit(dt);
    for (const car of [...this.parking.vehicles]) {
      const near = car.x > SPACE_QUEUE.x - SIGHT && Math.abs(car.y - NEAR_LANE) < 0.3;
      if (car.kind === VehicleKind.Taxi && near) this.taxiArrives(car);
      if (car.searching === null || this.inside.includes(car) || car === this.atTurning) continue;
      if (near) {
        this.arrive(car);
      } else if ((car.stopped || car.waited > 0) && this.parking.losesPatience(car, dt)) {
        this.turnRound(car);
      }
    }
    for (const car of [...this.inside]) {
      if (!this.parking.losesPatience(car, dt)) continue;
      const place = this.inside.indexOf(car);
      if (place === 0) this.noticing = null;
      this.inside.splice(place, 1);
      // Out along the bottom lane to the way out.
      Object.assign(car, { holding: false, stopped: false });
      car.legs = [
        { to: { x: WAY_IN, y: LANE_2 }, speed: OUTSIDE.laneSpeed },
        { to: { x: WAY_OUT, y: LANE_2 }, speed: OUTSIDE.laneSpeed },
        ...this.ontoRoad(),
      ];
    }
    const waiting = this.atTurning;
    if (waiting && this.parking.losesPatience(waiting, dt)) {
      this.atTurning = null;
      this.turnRound(waiting);
    }
  }

  /** A driver who turned in has parked. */
  parked(car: Vehicle): void {
    const from = this.reached.get(car);
    if (from === undefined) return;
    this.parkingSeconds += this.parking.now - from;
    this.parkedHere++;
  }

  /**
   * Vehicles held up on the public road while waiting to turn off it, into the car park or for fuel,
   * and any that cannot even get onto the road for the queue.
   */
  queueOnRoad(offRoad: readonly Vehicle[]): number {
    const { top } = CAR_PARK.road;
    const isTurning = (car: Vehicle): boolean =>
      car.searching !== null || car.fuel || car.legs.some(({ to }) => to.y < top);
    const isWaiting = (car: Vehicle): boolean =>
      car.y > top && (car.stopped || car.waited > 0) && isTurning(car);
    return (
      this.parking.vehicles.filter(isWaiting).length + offRoad.filter((car) => car.held > 0).length
    );
  }

  /** Something is stuck in the way in, so anybody else turning in would be left on the road. */
  private backedUp(from = CAR_PARK.bottom - 3): boolean {
    return this.parking.vehicles.some(
      ({ x, y, waited }) => Math.abs(x - WAY_IN) < 1 && y > from && waited > 0,
    );
  }

  /** At the turning: a space, a place to wait inside, a wait on the road, or on past. */
  private arrive(car: Vehicle): void {
    this.reached.set(car, this.parking.now);
    const spaces = this.parking.freeSpaces(car.kind);
    // A marshal sends nobody into a way in that is already backed up to the road.
    const held = this.marshals.atTurning && this.backedUp();
    if (this.inside.length === 0 && this.atTurning === null && spaces > 0 && !held) {
      const bay = this.parking.freeBay(car.kind);
      if (bay !== null) {
        this.park(car, bay, spaces, [
          { to: { x: WAY_IN, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
        ]);
        return;
      }
    }
    if (!this.full && this.atTurning === null) {
      this.goInside(car);
    } else if (!this.marshals.atTurning && !this.atTurning && this.rng() < TRAFFIC.ignoreSign) {
      // Carries on to SPACE_QUEUE, and stops there.
      this.atTurning = car;
    } else {
      this.drivePast(car);
    }
  }

  /**
   * A marshal will not let a taxi turn into a way in that is backed up to the road. It goes round the
   * block and tries again, and its passenger waits longer.
   */
  private taxiArrives(taxi: Vehicle): void {
    const [next] = taxi.legs;
    const turning = next?.to.x === WAY_IN && next.to.y === NEAR_LANE;
    if (!turning || !this.marshals.atTurning || !this.backedUp()) return;
    this.parking.goRound(taxi, TRAFFIC.roundTheBlock);
    this.marshals.wave(
      MarshalPost.Turning,
      { x: ROAD_ENDS.right, y: NEAR_LANE },
      'Sending a taxi round the block',
    );
  }

  /** The driver at the front of those inside takes a space once they notice it. */
  private admit(dt: number): void {
    const [first] = this.inside;
    // Nobody pulls out into a way in that is not moving.
    if (first?.stopped && !this.backedUp(WAIT.head - 8)) {
      if (this.noticing === null && this.parking.freeSpaces(first.kind) > 0) {
        const [soonest, latest] = TRAFFIC.noticeSpace[this.marshals.count] ?? [0, 0];
        this.noticing = randomRange(this.rng, soonest, latest);
      }
      if (this.noticing !== null) this.noticing -= dt;
      if (this.noticing !== null && this.noticing <= 0) {
        this.noticing = null;
        const spaces = this.parking.freeSpaces(first.kind);
        const bay = this.parking.freeBay(first.kind);
        if (bay !== null) {
          this.inside.shift();
          const lane = laneOf(bay);
          const out: Leg[] = [
            { to: { x: WAY_IN, y: Math.max(lane, WAIT.head - 2) }, speed: OUTSIDE.laneSpeed },
          ];
          this.park(first, bay, spaces, out);
          this.marshals.wave(
            MarshalPost.Lanes,
            bayCentre(bay),
            'Pointing a driver to a free space',
          );
        }
      }
    }
    // Somebody waiting at the turning goes in once there is room.
    const waiting = this.atTurning;
    if (waiting && !this.full) {
      this.atTurning = null;
      this.goInside(waiting);
    }
  }

  /** Off to a bay. Unless a marshal tells them where it is, drivers crawl along looking when spaces are few. */
  private park(car: Vehicle, bay: number, spaces: number, start: Leg[]): void {
    const spot = bayCentre(bay);
    const lane = laneOf(bay);
    const looking = !this.marshals.atTurning && spaces <= TRAFFIC.scarce;
    Object.assign(car, { bay, searching: null, holding: false, stopped: false });
    car.legs = [
      ...start,
      { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
      { to: { x: spot.x, y: lane }, speed: looking ? TRAFFIC.lookingSpeed : OUTSIDE.laneSpeed },
      { to: spot, speed: OUTSIDE.parkingSpeed },
    ];
    this.marshals.wave(MarshalPost.Turning, spot, 'Telling a driver where the spaces are');
  }

  /** Up the side of the way in, clear of anybody in it, to wait beside it. */
  private goInside(car: Vehicle): void {
    Object.assign(car, { holding: false, stopped: false });
    car.legs = [
      { to: { x: WAIT.x, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: { x: WAIT.x, y: WAIT.head }, speed: OUTSIDE.laneSpeed, wait: FOREVER },
    ];
    this.inside.push(car);
    this.marshals.wave(
      MarshalPost.Turning,
      { x: WAIT.x, y: WAIT.head },
      'Waving a driver in to wait',
    );
  }

  private drivePast(car: Vehicle): void {
    Object.assign(car, { holding: false, stopped: false, searching: null });
    car.legs = [{ to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed }];
    this.drovePast++;
    this.parking.lose(car);
    this.marshals.wave(
      MarshalPost.Turning,
      { x: ROAD_ENDS.right, y: NEAR_LANE },
      'Waving drivers on: the car park is full',
    );
  }

  /** Turns round and goes back the way they came. */
  private turnRound(car: Vehicle): void {
    Object.assign(car, { holding: false, stopped: false, pushing: 4 });
    car.legs = [
      { to: { x: car.x + 2, y: FAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.left, y: FAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
  }

  private ontoRoad(): Leg[] {
    const out: Point = { x: WAY_OUT, y: NEAR_LANE };
    return [
      { to: out, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
  }
}
