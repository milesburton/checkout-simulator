import { CATALOG, DELIVERY, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomChoice, randomInt, randomRange, weightedChoice } from '../utils';
import type { Rng } from '../utils';
import { CourierState, VehicleKind } from './types';
import type { AppOrder } from './Orders';
import type { CatalogItem, Point } from './types';

/** The parts of the store a courier can see and act on. */
export interface CourierWorld {
  readonly map: TileMap;
  readonly guardianCount: number;
  speedAt(position: Point): number;
}

/** Somewhere a member of staff has to be, and for how long, to get an order ready. */
export interface Errand {
  at: Point;
  seconds: number;
}

/** Collects an order for a delivery app. Cannot leave without help from a member of staff. */
export class Courier {
  readonly vehicle: VehicleKind;
  readonly order: CatalogItem[];
  readonly position: Point = { ...LAYOUT.entrance };
  readonly speed: number;
  state = CourierState.Arriving;
  /** Position in the collection area, which they keep until a better one comes free. */
  slot = -1;
  waited = 0;
  /** A member of staff is dealing with their order. */
  claimed = false;
  collected = false;
  /** Their order, when the store has staff to pick and pack it while they are on the way. */
  ticket: AppOrder | null = null;

  private readonly patience: number;
  private readonly handover: number;
  private readonly needsFetching: boolean;
  private path: Point[] = [];

  constructor(
    readonly id: number,
    private readonly rng: Rng,
  ) {
    this.vehicle = weightedChoice(rng, DELIVERY.vehicles);
    const menu = CATALOG.filter((item) => !item.ageRestricted);
    const size = randomInt(rng, ...DELIVERY.items);
    this.order = Array.from({ length: size }, () => randomChoice(rng, menu));
    this.speed = randomRange(rng, 1.4, 1.8);
    this.patience = randomRange(rng, ...DELIVERY.patience);
    this.handover = randomRange(rng, ...DELIVERY.handover);
    this.needsFetching = rng() < DELIVERY.missingItem;
  }

  get orderValue(): number {
    return this.order.reduce((sum, item) => sum + item.price, 0);
  }

  get orderCost(): number {
    return this.order.reduce((sum, item) => sum + item.cost, 0);
  }

  get isWaiting(): boolean {
    return this.state === CourierState.Waiting;
  }

  /** At the counter, rather than in the line behind it. */
  get isAtCounter(): boolean {
    return this.isWaiting && this.path.length === 0 && this.slot < LAYOUT.collection.staff.length;
  }

  takeSlot(slot: number, map: TileMap): void {
    this.slot = slot;
    const { couriers } = LAYOUT.collection;
    const target = couriers[Math.min(slot, couriers.length - 1)];
    this.path = map.findPath(this.position, target) ?? [];
  }

  /** What staff have to do: hand over the bag, and sometimes fetch something that was left out. */
  errands(map: TileMap): Errand[] {
    const desk = LAYOUT.collection.staff[this.slot];
    const errands: Errand[] = [{ at: desk, seconds: this.handover }];
    if (this.needsFetching) {
      const category = map.hasFoodToGo
        ? this.order[0].category
        : (this.order[0].elsewhere ?? this.order[0].category);
      errands.push(
        { at: randomChoice(this.rng, map.browsingSpots(category)), seconds: DELIVERY.fetch },
        { at: desk, seconds: DELIVERY.fetch },
      );
    }
    return errands;
  }

  update(dt: number, world: CourierWorld): void {
    const pace = this.speed * world.speedAt(this.position) * dt;
    const arrived = followPath(this.position, this.path, pace);
    switch (this.state) {
      case CourierState.Arriving:
        if (arrived) this.state = CourierState.Waiting;
        break;
      case CourierState.Waiting:
        this.waited += dt;
        if (this.claimed) break;
        if (
          this.ticket === null &&
          world.guardianCount === 0 &&
          this.isAtCounter &&
          this.waited > TIMING.noGuardianDelay + this.handover
        ) {
          // As at the self-checkouts, a manager eventually comes over.
          this.leave(world.map, true);
        } else if (this.waited > this.patience) {
          this.leave(world.map, false);
        }
        break;
      case CourierState.Leaving:
        if (arrived) this.state = CourierState.Gone;
        break;
      case CourierState.Gone:
        break;
    }
  }

  leave(map: TileMap, collected: boolean): void {
    this.collected = collected;
    this.state = CourierState.Leaving;
    this.slot = -1;
    this.path = map.findPath(this.position, LAYOUT.entrance) ?? [];
  }
}
