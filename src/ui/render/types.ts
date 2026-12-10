import type { Medic } from '../../sim/Ambulance';
import type { Vehicle, Walker } from '../../sim/CarPark';
import type { Cashier } from '../../sim/Cashier';
import type { Courier } from '../../sim/Courier';
import type { Customer } from '../../sim/Customer';
import type { Guardian } from '../../sim/Guardian';
import type { OrderStaff } from '../../sim/Orders';
import type { Officer } from '../../sim/Police';
import type { SecurityGuard } from '../../sim/SecurityGuard';
import type { Thief } from '../../sim/Thief';
import type { WarehouseWorker } from '../../sim/Stockroom';
import type { Point } from '../../sim/types';

/** Anybody who is drawn as a person. */
export type Person =
  | Customer
  | Guardian
  | Cashier
  | SecurityGuard
  | Officer
  | Medic
  | Thief
  | Courier
  | OrderStaff
  | WarehouseWorker
  | Walker;

export interface Track extends Point {
  heading: number;
}

/** Something that has to be drawn in order of distance from the viewer. */
export interface Drawable {
  depth: number;
  draw: () => void;
}

/** Something to draw, or a person, whose position is smoothed between ticks. */
export type Tracked = Person | Vehicle;
