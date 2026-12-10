import type { Point, VehicleKind } from '../types';
import type { Load, Vehicle, Visitor, Walker } from './types';

/** A vehicle standing nowhere in particular, with nobody in it and nowhere to go. */
export function blankVehicle(id: number, kind: VehicleKind, colour: number): Vehicle {
  return {
    id,
    kind,
    colour,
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

/** Somebody on foot at `from`, going nowhere yet. */
export function blankWalker(
  { id, profile }: Pick<Visitor, 'id' | 'profile'>,
  from: Point,
  load: Load,
  speed: number,
): Walker {
  return {
    id,
    profile,
    isThief: false,
    isOfficer: false,
    isMedic: false,
    isPatient: false,
    isMotorist: false,
    position: { ...from },
    load,
    speed,
    steps: [],
    boards: null,
    gettingIn: false,
    waitsForBus: false,
    inbound: null,
  };
}
