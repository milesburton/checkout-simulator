import type { Rng } from '../../utils';
import { VehicleKind } from '../types';
import { BAY_COUNT, CAR_PARK, isParkingBay } from './layout';
import type { Vehicle } from './types';

/** Which bays are free, for whom. Two-wheelers use their own bays by the kerb first. */

export function freeSpaces(vehicles: readonly Vehicle[], kind: VehicleKind): number {
  const taken = new Set(vehicles.map((each) => each.bay));
  let free = 0;
  for (let bay = 0; bay < BAY_COUNT + CAR_PARK.courierBays.count; bay++) {
    const fits = bay < BAY_COUNT ? isParkingBay(bay) : kind !== VehicleKind.Car;
    if (fits && !taken.has(bay)) free++;
  }
  return free;
}

/** A free bay, or null. People prefer the rows nearest the store. */
export function freeBay(vehicles: readonly Vehicle[], kind: VehicleKind, rng: Rng): number | null {
  const taken = new Set(vehicles.map((each) => each.bay));
  if (kind !== VehicleKind.Car) {
    for (let i = 0; i < CAR_PARK.courierBays.count; i++) {
      if (!taken.has(BAY_COUNT + i)) return BAY_COUNT + i;
    }
  }
  const free: number[] = [];
  for (let bay = 0; bay < BAY_COUNT; bay++) {
    if (isParkingBay(bay) && !taken.has(bay)) free.push(bay);
  }
  return free.length > 0 ? free[Math.floor(rng() ** 2 * free.length)] : null;
}
