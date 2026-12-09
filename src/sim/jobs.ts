import type { Tile, TileMap } from '../tileMap';
import type { Point } from './types';

/** What a member of staff pushes or carries while doing a job. */
export enum Carried {
  Cage = 'cage',
  Basket = 'basket',
  Trolley = 'trolley',
}

/** A job that takes a cashier or guardian away from the tills: restocking, or a go-back. */
export interface StaffJob {
  /** Items still on the cage, or in the basket or trolley. */
  readonly load: number;
  readonly carried: Carried | null;
  /** True while it is out on the shop floor, in everybody's way. */
  readonly inTheWay: boolean;
  /** The shelf being filled right now, if any. */
  readonly filling: Tile | null;
  /** What the sign over them says while they work at a shelf. */
  readonly sign: string;
  /** Moves the worker and gets on with the job. Returns true once it is finished. */
  update(position: Point, dt: number, map: TileMap): boolean;
}
