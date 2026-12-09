import { DELIVERY, STAFF } from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { followPath, randomChoice, randomRange } from '../utils';
import type { Rng } from '../utils';
import type { Courier } from './Courier';
import type { CatalogItem, Category, Point } from './types';

export enum OrderState {
  Placed = 'Waiting to be picked',
  Picking = 'Being picked',
  ToPack = 'Waiting to be packed',
  Packing = 'Being packed',
  Ready = 'Bagged and waiting',
  Collected = 'Collected',
  Cancelled = 'Cancelled',
}

/** A delivery-app order: placed before its courier sets off, then picked, packed and handed over. */
export class AppOrder {
  state = OrderState.Placed;
  /** What the picker found. Anything sold out is left off. */
  readonly picked: CatalogItem[] = [];
  missing = 0;
  readyAt: number | null = null;

  constructor(
    readonly id: number,
    readonly items: readonly CatalogItem[],
    readonly placedAt: number,
  ) {}

  get value(): number {
    return this.picked.reduce((sum, item) => sum + item.price, 0);
  }

  get isOpen(): boolean {
    return this.state !== OrderState.Collected && this.state !== OrderState.Cancelled;
  }
}

/** The parts of the store the online order team can see and act on. */
export interface OrderWorld {
  readonly map: TileMap;
  readonly clock: number;
  readonly orders: readonly AppOrder[];
  /** A courier at the counter whose bag is ready, for the desk to serve. */
  claimHandover(): Courier | null;
  orderCollected(courier: Courier): void;
  takeStock(shelf: Tile, wanted: number): number;
  reportMissing(value: number): void;
  /** Puts what was picked for a cancelled order back on the shelves. */
  putBack(items: readonly CatalogItem[]): void;
  /** Where a product is shelved, which depends on whether there is a food-to-go area. */
  shelvedAt(item: CatalogItem): Category;
}

export enum OrderStaffState {
  AtDesk = 'Minding the collection desk',
  HandingOver = 'Checking a code and handing over an order',
  Packing = 'Packing an order',
  Picking = 'Picking an order',
  Delivering = 'Taking a picked order to the desk',
  Waiting = 'Waiting for the next order',
}

interface Stop extends Point {
  shelf: Tile;
  items: CatalogItem[];
}

/**
 * Online order staff. The first is on the desk: they pack what the pickers bring, and check each
 * courier's code before handing the bag over, so the store knows what has been collected. The rest
 * pick orders round the store with a tote. On their own, the desk does the picking too.
 */
export class OrderStaff {
  readonly position: Point;
  state: OrderStaffState;
  order: AppOrder | null = null;
  courier: Courier | null = null;

  private stops: Stop[] = [];
  private path: Point[] = [];
  private timer = 0;

  constructor(
    readonly id: number,
    private readonly rng: Rng,
    /** Whether they mind the desk, rather than pick. */
    readonly onDesk: boolean,
  ) {
    this.position = { ...this.home };
    this.state = onDesk ? OrderStaffState.AtDesk : OrderStaffState.Waiting;
  }

  /** Behind the counter: the desk for whoever minds it, alongside for the pickers. */
  private get home(): Point {
    const { staff } = LAYOUT.collection;
    return { ...staff[this.onDesk ? 0 : 1 + ((this.id - 1) % (staff.length - 1))] };
  }

  /** How many items are in their tote, or the bag they are packing or handing over. */
  get load(): number {
    if (this.state === OrderStaffState.HandingOver) return this.courier?.order.length ?? 0;
    return this.order?.picked.length ?? 0;
  }

  get isSettled(): boolean {
    return this.path.length === 0;
  }

  update(dt: number, world: OrderWorld, pickers: number): void {
    if (this.order?.state === OrderState.Cancelled) this.dropCancelled(world);
    if (!followPath(this.position, this.path, STAFF.speed * dt)) return;
    this.timer -= dt;
    if (this.timer > 0) return;

    switch (this.state) {
      case OrderStaffState.AtDesk:
      case OrderStaffState.Waiting:
        this.findWork(world, pickers);
        break;
      case OrderStaffState.HandingOver:
        if (this.courier) world.orderCollected(this.courier);
        this.courier = null;
        this.backToDesk(world.map);
        break;
      case OrderStaffState.Packing:
        if (this.order) {
          this.order.state = OrderState.Ready;
          this.order.readyAt = world.clock;
        }
        this.order = null;
        this.backToDesk(world.map);
        break;
      case OrderStaffState.Picking:
        this.pickStop(world);
        break;
      case OrderStaffState.Delivering:
        if (this.order) this.order.state = OrderState.ToPack;
        this.order = null;
        this.backToDesk(world.map);
        break;
    }
  }

  private findWork(world: OrderWorld, pickers: number): void {
    if (this.onDesk) {
      const courier = world.claimHandover();
      if (courier) {
        this.courier = courier;
        this.state = OrderStaffState.HandingOver;
        this.timer = randomRange(this.rng, ...DELIVERY.deskHandover);
        return;
      }
      const toPack = world.orders.find((each) => each.state === OrderState.ToPack);
      if (toPack) {
        toPack.state = OrderState.Packing;
        this.order = toPack;
        this.state = OrderStaffState.Packing;
        this.timer = DELIVERY.packBag + DELIVERY.packPerItem * toPack.picked.length;
        return;
      }
    }
    // Pickers pick; the desk only does when there is nobody else to.
    const next = this.onDesk && pickers > 0 ? undefined : nextToPick(world);
    if (next) {
      this.startPicking(next, world);
      return;
    }
    this.timer = DELIVERY.lookEvery;
  }

  private startPicking(order: AppOrder, world: OrderWorld): void {
    order.state = OrderState.Picking;
    this.order = order;
    this.state = OrderStaffState.Picking;
    // One stop for each part of the store, visited nearest first.
    const byCategory = new Map<Category, CatalogItem[]>();
    for (const item of order.items) {
      const category = world.shelvedAt(item);
      byCategory.set(category, [...(byCategory.get(category) ?? []), item]);
    }
    const stops = [...byCategory].flatMap(([category, items]) => {
      const spots = world.map.browsingSpots(category);
      return spots.length > 0 ? [{ ...randomChoice(this.rng, spots), items }] : [];
    });
    this.stops = [];
    let from: Point = this.position;
    while (stops.length > 0) {
      const distance = (stop: Point): number => Math.hypot(stop.x - from.x, stop.y - from.y);
      const nearest = stops.reduce((best, each) => (distance(each) < distance(best) ? each : best));
      stops.splice(stops.indexOf(nearest), 1);
      this.stops.push(nearest);
      from = nearest;
    }
    this.headToStop(world.map);
  }

  private headToStop(map: TileMap): void {
    const stop = this.stops[0];
    if (!stop && this.order?.picked.length === 0) {
      // Everything had sold out: the app cancels the order.
      this.order.state = OrderState.Cancelled;
      this.order = null;
      this.backToDesk(map);
      return;
    }
    if (!stop) {
      this.state = OrderStaffState.Delivering;
      this.goTo(map, LAYOUT.collection.staff[0], DELIVERY.dropTote);
      return;
    }
    this.goTo(map, stop, DELIVERY.pickStop + DELIVERY.pickPerItem * stop.items.length);
  }

  /** Takes what they can find off the shelf, then moves on. */
  private pickStop(world: OrderWorld): void {
    const stop = this.stops.shift();
    const order = this.order;
    if (stop && order) {
      for (const item of stop.items) {
        if (world.takeStock(stop.shelf, 1) === 1) order.picked.push(item);
        else {
          order.missing++;
          world.reportMissing(item.price);
        }
      }
    }
    this.headToStop(world.map);
  }

  /** The courier gave up: whatever was picked goes back, and they get on with the next one. */
  private dropCancelled(world: OrderWorld): void {
    if (this.order) world.putBack(this.order.picked);
    this.order = null;
    this.stops = [];
    this.backToDesk(world.map);
  }

  private backToDesk(map: TileMap): void {
    this.state = this.onDesk ? OrderStaffState.AtDesk : OrderStaffState.Waiting;
    this.goTo(map, this.home, 0);
  }

  private goTo(map: TileMap, target: Point, seconds: number): void {
    this.path = map.findPath(this.position, target) ?? [];
    this.timer = seconds;
  }
}

/** The order that has been waiting longest for a picker, once it has come in. */
function nextToPick(world: OrderWorld): AppOrder | undefined {
  return world.orders.find(
    (each) => each.state === OrderState.Placed && each.placedAt <= world.clock,
  );
}
