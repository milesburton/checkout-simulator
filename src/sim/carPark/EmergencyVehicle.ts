import { MEDICAL, OUTSIDE, POLICE } from '../../data';
import { VehicleKind } from '../types';
import type { Point } from '../types';
import {
  AMBULANCE_BAY,
  CAR_PARK,
  FAR_LANE,
  MEDIC_IDS,
  NEAR_LANE,
  OFFICER_IDS,
  POLICE_BAY,
  ROAD_ENDS,
  VEHICLE_LENGTH,
  WAY_IN,
  crewRoute,
  entranceDoor,
  exitDoor,
  pathLength,
} from './layout';
import type { Step, Street, Vehicle, Visitor } from './types';

/** What kind of emergency vehicle it is, where it stops, and who comes with it. */
export interface Callout {
  readonly kind: VehicleKind;
  readonly bay: number;
  readonly stop: Point;
  /** Where the crew get in and out: beside a police car, or by the side door of an ambulance. */
  readonly side: Point;
  readonly crew: readonly number[];
  /** The store door the crew use. */
  door(): Point;
  /** Seconds before the crew walk in that the vehicle comes into view, and that they get out. */
  readonly drive: number;
  readonly getOut: number;
  readonly crewFlag: 'isOfficer' | 'isMedic';
  readonly passengerFlag: 'isThief' | 'isPatient';
  /** Walking pace back to the vehicle, and seconds to get everybody in once there. */
  readonly pace: number;
  readonly loading: number;
  /** In single file, with a stretcher between them, rather than side by side. */
  readonly singleFile: boolean;
}

export const POLICE_CALLOUT: Callout = {
  kind: VehicleKind.Police,
  bay: POLICE_BAY,
  stop: CAR_PARK.policeStop,
  side: { x: CAR_PARK.policeStop.x - 1, y: CAR_PARK.policeStop.y - 1.3 },
  crew: OFFICER_IDS,
  door: exitDoor,
  drive: POLICE.drive,
  getOut: POLICE.getOut,
  crewFlag: 'isOfficer',
  passengerFlag: 'isThief',
  pace: 1.2,
  loading: 0,
  singleFile: false,
};

export const AMBULANCE_CALLOUT: Callout = {
  kind: VehicleKind.Ambulance,
  bay: AMBULANCE_BAY,
  stop: CAR_PARK.ambulanceStop,
  side: {
    x: CAR_PARK.ambulanceStop.x + VEHICLE_LENGTH[VehicleKind.Ambulance] / 2 + 0.4,
    y: CAR_PARK.ambulanceStop.y - 1.1,
  },
  crew: MEDIC_IDS,
  door: entranceDoor,
  drive: MEDICAL.drive,
  getOut: MEDICAL.getOut,
  crewFlag: 'isMedic',
  passengerFlag: 'isPatient',
  pace: MEDICAL.carrySpeed,
  loading: MEDICAL.loading,
  singleFile: true,
};

/** Tiles between people walking in single file, so that a stretcher fits between them. */
const FILE_GAP = 1.3;

/**
 * A police car or an ambulance: it arrives down the middle of the road, the crew walk in, and they
 * leave with whoever they are taking away.
 */
export class EmergencyVehicle {
  private visit: { at: number; car: Vehicle | null; gotOut: boolean } | null = null;
  /** The last one to have been sent on its way. */
  private leaving: Vehicle | null = null;

  constructor(
    private readonly street: Street,
    readonly callout: Callout,
  ) {}

  /** Whether the last one sent on its way has pulled away, with everybody aboard. */
  get departed(): boolean {
    return this.leaving !== null && this.leaving.bay === null;
  }

  /** The crew will walk in at the given time. */
  expect(at: number): void {
    this.visit = { at, car: null, gotOut: false };
  }

  /** Brings the vehicle in, then the crew out of it, in time to walk in when expected. */
  update(): void {
    const { visit, street, callout } = this;
    if (!visit) return;
    const left = visit.at - street.now;
    if (!visit.car && left <= callout.drive) {
      const car = street.newVehicle(callout.kind);
      const lane = CAR_PARK.lanes[0] + CAR_PARK.laneWidth / 2;
      const { x } = callout.stop;
      // Down the middle of the road, past whatever is queuing.
      const middle = (NEAR_LANE + FAR_LANE) / 2;
      Object.assign(car, { x: ROAD_ENDS.left, y: middle, bay: callout.bay });
      car.legs = [
        { to: { x: WAY_IN, y: middle }, speed: OUTSIDE.policeSpeed },
        { to: { x: WAY_IN, y: lane }, speed: OUTSIDE.laneSpeed },
        { to: { x: x - 6, y: lane }, speed: OUTSIDE.laneSpeed },
        { to: callout.stop, speed: OUTSIDE.laneSpeed },
      ];
      visit.car = car;
      street.vehicles.push(car);
    }
    if (visit.car && !visit.gotOut && left <= callout.getOut) {
      visit.gotOut = true;
      // Like lorries, they are on time even if the traffic was not.
      Object.assign(visit.car, callout.stop, { legs: [], heading: 0 });
      const route = this.route().reverse();
      callout.crew.forEach((id, place) => {
        const walker = street.newWalker({ id, profile: null }, route[0], { items: 0 });
        walker[callout.crewFlag] = true;
        walker.position.x += place * 0.8;
        walker.speed = pathLength(route) / Math.max(1, left);
        walker.steps = route.slice(1).map((to) => ({ to: { x: to.x + place * 0.6, y: to.y } }));
        street.walkers.push(walker);
      });
    }
  }

  /** The crew have come out again, with whoever they are taking away. */
  leave(passengers: readonly Pick<Visitor, 'id' | 'profile'>[]): void {
    const car = this.visit?.car;
    if (!car) return;
    this.visit = null;
    this.leaving = car;
    const { street, callout } = this;
    const route = this.route();
    const [lead, ...rest] = callout.crew.map((id) => ({ id, profile: null }));
    // In single file the patient goes between the crew, and otherwise everybody walks abreast.
    const order = callout.singleFile
      ? [lead, ...passengers, ...rest]
      : [lead, ...rest, ...passengers];
    const party = order.map((visitor, place) => {
      const walker = street.newWalker(visitor, route[0], { items: 0 });
      const isCrew = callout.crew.includes(visitor.id);
      const offset = callout.singleFile ? 0 : place * 0.5;
      const steps: Step[] = route.slice(1).map((to) => ({ to: { x: to.x + offset, y: to.y } }));
      if (callout.singleFile) {
        // They set off one after another, and wait in a line along the kerb by the side door.
        if (place > 0) steps.unshift({ wait: (place * FILE_GAP) / callout.pace });
        const { x, y } = callout.side;
        steps[steps.length - 1] = { to: { x: x + place * 0.7, y } };
      }
      if (callout.loading > 0) steps.push({ wait: callout.loading });
      walker[isCrew ? callout.crewFlag : callout.passengerFlag] = true;
      return Object.assign(walker, { speed: callout.pace, steps, boards: car });
    });
    street.walkers.push(...party);
  }

  private route(): Point[] {
    return crewRoute(this.callout.door(), this.callout.side);
  }
}
