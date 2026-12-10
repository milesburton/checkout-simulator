import { OUTSIDE } from '../../data';
import type { Point } from '../types';
import {
  CAR_PARK,
  MIDDLE_LANE,
  NEAR_LANE,
  ROAD_ENDS,
  VEHICLE_LENGTH,
  WAY_OUT,
  bayCentre,
  bayHeading,
  isEmergency,
  laneOf,
} from './layout';
import type { Vehicle, Walker } from './types';

/** How vehicles move: along their legs, round each other, and away again. */

/** Moves a vehicle along its legs, giving way to whatever is in front of it. */
export function drive(
  vehicle: Vehicle,
  moving: readonly Vehicle[],
  walkers: readonly Walker[],
  dt: number,
): void {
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
    // Everybody makes way for the police and ambulances.
    const yields = vehicle.pushing === 0 && !isEmergency(vehicle.kind);
    const blocker = yields ? blockerOf(vehicle, ux, uy, moving, walkers) : null;
    if (blocker) {
      vehicle.waited += dt;
      vehicle.held += dt;
      if (blocker !== 'person' && waitsToTurn(blocker) && overtake(vehicle, blocker, ux)) return;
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

/** Stopped, or slowing, to turn off the road: for fuel, or at the turning into a full car park. */
function waitsToTurn(other: Vehicle): boolean {
  return other.fuel || (other.searching !== null && other.stopped);
}

/**
 * Somebody stuck behind a driver waiting to turn off the road pulls out and passes them down the
 * middle of the road. Returns true if they do.
 */
function overtake(vehicle: Vehicle, blocker: Vehicle, ux: number): boolean {
  const onNearLane = Math.abs(vehicle.y - NEAR_LANE) < 0.3 && ux > 0.9;
  if (vehicle.fuel || !onNearLane || blocker.y > NEAR_LANE + 0.3) return false;
  // Nobody passes the turning they want.
  if (vehicle.searching !== null && !blocker.fuel) return false;
  if (vehicle.waited < OUTSIDE.overtakeAfter) return false;
  vehicle.legs.unshift(
    { to: { x: vehicle.x + 2.5, y: MIDDLE_LANE }, speed: OUTSIDE.laneSpeed },
    { to: { x: blocker.x + 4, y: MIDDLE_LANE }, speed: OUTSIDE.laneSpeed },
    { to: { x: blocker.x + 7, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
  );
  // Until they are clear of the car in front.
  Object.assign(vehicle, { pushing: 1, waited: 0 });
  return true;
}

/** The vehicle, or somebody on foot, close in front: null if the way is clear. */
function blockerOf(
  self: Vehicle,
  ux: number,
  uy: number,
  moving: readonly Vehicle[],
  walkers: readonly Walker[],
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
  const person = walkers.some(({ position }) =>
    isAhead(position, VEHICLE_LENGTH[self.kind] / 2 + OUTSIDE.yieldGap, 1.2),
  );
  return person ? 'person' : null;
}

/** A police car or an ambulance pulls away from the kerb outside the store. */
export function emergencyDriveOff(car: Vehicle): void {
  const lane = CAR_PARK.lanes[0] + CAR_PARK.laneWidth / 2;
  car.bay = null;
  car.legs = [
    { to: { x: car.x + 6, y: lane }, speed: OUTSIDE.laneSpeed },
    { to: { x: WAY_OUT, y: lane }, speed: OUTSIDE.laneSpeed },
    { to: { x: WAY_OUT, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
    { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
  ];
}

/** Backs out of its bay and heads off down the road. */
export function driveOff(vehicle: Vehicle): void {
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
