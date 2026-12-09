import { OUTSIDE, POLICE } from '../../data';
import { VehicleKind } from '../types';
import {
  CAR_PARK,
  FAR_LANE,
  NEAR_LANE,
  OFFICER_IDS,
  POLICE_BAY,
  ROAD_ENDS,
  WAY_IN,
  pathLength,
  policeRoute,
} from './layout';
import type { Street, Vehicle } from './types';

/** A police visit: the car arrives, officers walk in, and they leave with whoever they arrested. */
export class PoliceCar {
  private visit: { at: number; car: Vehicle | null; gotOut: boolean } | null = null;

  /** Officers will walk in at the given time. */
  expect(at: number): void {
    this.visit = { at, car: null, gotOut: false };
  }

  /** Brings the car in, then the officers out of it, in time to walk in when expected. */
  update(street: Street): void {
    const { visit } = this;
    if (!visit) return;
    const left = visit.at - street.now;
    if (!visit.car && left <= POLICE.drive) {
      const car = street.newVehicle(VehicleKind.Police);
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
      visit.car = car;
      street.vehicles.push(car);
    }
    if (visit.car && !visit.gotOut && left <= POLICE.getOut) {
      visit.gotOut = true;
      // Like lorries, they are on time even if the traffic was not.
      Object.assign(visit.car, CAR_PARK.policeStop, { legs: [], heading: 0 });
      const route = policeRoute().reverse();
      OFFICER_IDS.forEach((id, place) => {
        const walker = street.newWalker({ id, profile: null }, route[0], { items: 0 });
        walker.isOfficer = true;
        walker.position.x += place * 0.8;
        walker.speed = pathLength(route) / Math.max(1, left);
        walker.steps = route.slice(1).map((to) => ({ to: { x: to.x + place * 0.6, y: to.y } }));
        street.walkers.push(walker);
      });
    }
  }

  /** They have come out again, with whoever they arrested. */
  leave(street: Street, thieves: readonly number[]): void {
    const car = this.visit?.car;
    if (!car) return;
    this.visit = null;
    const route = policeRoute();
    const party = [...OFFICER_IDS, ...thieves].map((id, place) => {
      const walker = street.newWalker({ id, profile: null }, route[0], { items: 0 });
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
    street.walkers.push(...party);
  }
}
