import type { Tile, TileMap } from '../../tileMap';
import type { Checkout } from '../Checkout';
import type { Conditions } from '../conditions';
import { CustomerProfile, Mobility, WalkOut } from '../types';
import type { CatalogItem, Point } from '../types';
import type { Customer } from '../Customer';

/** What a customer can see of the store, and what they are made from. */

/** The parts of the store a customer can see and act on. */
export interface CustomerWorld {
  readonly map: TileMap;
  readonly clock: number;
  chooseCheckout(customer: Customer): Checkout;
  /** Takes up to `wanted` items off a shelf or its neighbours. Returns how many there were. */
  takeStock(shelf: Tile, wanted: number): number;
  /** Told about the retail value of anything that had sold out. */
  reportMissing(value: number): void;
  /** Walking speed here as a share of normal: below 1 near an obstruction. */
  speedAt(position: Point): number;
  /** Another open queue that looks at least a little quicker than `remaining` seconds, if any. */
  quickerLane(customer: Customer, remaining: number): Checkout | null;
  /** Told when somebody walks out, before they set off, so their shopping can be left behind. */
  walkedOut(customer: Customer, why: WalkOut): void;
}

export interface Stop {
  position: Point & { shelf: Tile };
  dwellSeconds: number;
  items: CatalogItem[];
}

export interface CustomerOptions {
  id: number;
  seed: number;
  map: TileMap;
  enteredAt: number;
  /** Leave out to pick one at random using the profile weights. */
  profile?: CustomerProfile;
  /** Leave out for fine weather at a normal time of year. */
  conditions?: Conditions;
  /** How empty the toilet roll shelves are, 0 to 1. Only matters while people are panicking. */
  scarcity?: number;
  /** Seconds they were stuck in traffic or looking for a space. */
  delay?: number;
  /** Leave out to pick at random using the mobility weights. */
  mobility?: Mobility;
}

/** What happens when somebody cannot manage a self-checkout. */
export enum Struggle {
  /** They wait for a member of staff. */
  Help = 'help',
  /** They give up and go to a till. */
  Till = 'till',
}
