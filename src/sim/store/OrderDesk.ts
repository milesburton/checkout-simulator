import { DELIVERY, TRADING } from '../../data';
import { LAYOUT } from '../../tileMap';
import type { Tile, TileMap } from '../../tileMap';
import { createRng, randomExponential, randomRange } from '../../utils';
import type { Rng } from '../../utils';
import { Courier } from '../Courier';
import type { CourierWorld } from '../Courier';
import { runStart } from '../day';
import { AppOrder, OrderStaff, OrderState } from '../Orders';
import type { OrderWorld } from '../Orders';
import { CourierState } from '../types';
import type { CatalogItem, Category, DeliveryStats } from '../types';
import type { StoreContext } from './context';
import type { Shelves } from './Shelves';
import { average } from './totals';

function firstFree(taken: ReadonlySet<number>): number {
  let slot = 0;
  while (taken.has(slot)) slot++;
  return slot;
}

/**
 * Delivery-app orders, from coming in to being collected: the couriers on their way and at the
 * counter, and the staff who pick, pack and hand orders over.
 */
export class OrderDesk implements OrderWorld {
  couriers: Courier[] = [];
  /** App orders that have come in, or will by the time their courier is on the way. */
  orders: AppOrder[] = [];
  readonly staff: OrderStaff[];

  /** Couriers whose order is in, waiting to set off for the store. */
  private dispatched: { courier: Courier; at: number }[] = [];
  /** Couriers on their way, who the car park has been told about. */
  private readonly expected = new Map<number, Courier>();
  private nextCourier: number;
  private count = 0;
  /** Whether the ordering system is down at a time, so that no order can come in. */
  offlineAt: (clock: number) => boolean = () => false;
  /** Orders that could not be placed while it was, and their retail value. */
  refused = { orders: 0, value: 0 };

  constructor(
    private readonly store: StoreContext,
    private readonly shelves: Shelves,
    private readonly rng: Rng,
  ) {
    const { seed, orderStaff } = store.config;
    this.nextCourier = this.courierGap();
    this.staff = Array.from(
      { length: orderStaff },
      (_, id) => new OrderStaff(id, createRng(seed + 7919 * (id + 31)), id === 0),
    );
  }

  get map(): TileMap {
    return this.store.map;
  }

  get clock(): number {
    return this.store.clock;
  }

  /** Whether the order team has the desk, rather than the guardians. */
  get isStaffed(): boolean {
    return this.staff.length > 0;
  }

  /** Takes orders as they come in, and tells the car park which couriers are coming. */
  plan(horizon: number): void {
    const { config, carPark } = this.store;
    const start = runStart(config);
    const closing = config.closesAt * 3600;
    while (this.nextCourier <= horizon) {
      const at = this.nextCourier;
      // Orders are only collected while the store is open.
      if (start + at >= closing) {
        this.nextCourier = Infinity;
        break;
      }
      if (start + at < config.opensAt * 3600) {
        this.nextCourier = TRADING.before + this.courierGap();
        continue;
      }
      // Negative, so that they are never mistaken for a customer.
      const id = -++this.count;
      const courier = new Courier(id, createRng(Math.floor(this.rng() * 2 ** 32)));
      this.nextCourier += this.courierGap();
      if (this.offlineAt(at)) {
        this.refused.orders++;
        this.refused.value += courier.orderValue;
        continue;
      }
      if (!this.isStaffed) {
        this.dispatched.push({ courier, at });
        continue;
      }
      // With staff to pick it, the order comes in first and the courier follows.
      const arrives = at + randomRange(this.rng, ...DELIVERY.lead);
      if (start + arrives >= closing) continue;
      courier.ticket = new AppOrder(id, courier.order, at);
      this.orders.push(courier.ticket);
      this.dispatched.push({ courier, at: arrives });
    }
    const due = this.dispatched.filter((each) => each.at <= horizon);
    this.dispatched = this.dispatched.filter((each) => each.at > horizon);
    for (const { courier, at } of due) {
      this.expected.set(courier.id, courier);
      carPark.expect({ id: courier.id, profile: null, vehicle: courier.vehicle, at }, this.clock);
    }
  }

  /** The courier with this id, if it is one, now at the door. */
  arrived(id: number): Courier | undefined {
    const courier = this.expected.get(id);
    this.expected.delete(id);
    return courier;
  }

  /** Somebody gave up on the car park before they got here. */
  forget(id: number): void {
    this.expected.delete(id);
  }

  /** Sends a courier away because the doors are shut (power cut). */
  turnAwayCourier(courier: Courier): void {
    this.store.totals.couriers++;
    this.store.totals.cancelled++;
    this.store.carPark.left({ id: courier.id, profile: null }, { items: 0 });
  }

  /** During a power cut, sends any couriers already inside back out. */
  evacuateCouriers(): void {
    for (const courier of this.couriers) {
      if (!courier.collected) courier.leave(this.store.map, false);
    }
  }

  admit(courier: Courier): void {
    const { totals, carPark } = this.store;
    totals.couriers++;
    if (courier.ticket) {
      this.couriers.push(courier);
      return;
    }
    // With no order team, orders are picked off-screen before the courier gets here.
    const picked = courier.order.filter((item) => {
      const shelf = this.store.map.shelves.find(
        (each) => each.category === this.shelves.shelvedAt(item),
      );
      const found = shelf !== undefined && this.shelves.takeStock(shelf, 1) === 1;
      if (!found) this.reportMissing(item.price);
      return found;
    });
    if (picked.length === 0) {
      totals.cancelled++;
      this.store.notice('Delivery order cancelled: everything had sold out');
      carPark.left({ id: courier.id, profile: null }, { items: 0 });
      return;
    }
    courier.order.splice(0, courier.order.length, ...picked);
    this.couriers.push(courier);
  }

  update(dt: number, world: CourierWorld): void {
    this.assignCollectionSlots();
    for (const courier of this.couriers) courier.update(dt, world);
    const pickers = this.staff.length - 1;
    for (const member of this.staff) member.update(dt, this, pickers);
  }

  /** A courier for a guardian to serve, when there is no order team and no older call for help. */
  claimForGuardian(oldestCall: number | null): Courier | null {
    if (this.isStaffed) return null;
    const next = this.couriers
      .filter((courier) => courier.isAtCounter && !courier.claimed)
      .reduce<Courier | null>(
        (best, each) => (best && best.waited >= each.waited ? best : each),
        null,
      );
    if (!next) return null;
    if (oldestCall !== null && this.clock - oldestCall > next.waited) return null;
    next.claimed = true;
    return next;
  }

  claimHandover(): Courier | null {
    const ready = this.couriers.filter(
      (courier) =>
        courier.isAtCounter && !courier.claimed && courier.ticket?.state === OrderState.Ready,
    );
    if (ready.length === 0) return null;
    const next = ready.reduce((best, each) => (best.waited >= each.waited ? best : each));
    next.claimed = true;
    return next;
  }

  orderCollected(courier: Courier): void {
    const { ticket } = courier;
    if (ticket) {
      courier.order.splice(0, courier.order.length, ...ticket.picked);
      ticket.state = OrderState.Collected;
    }
    courier.leave(this.store.map, true);
  }

  takeStock(shelf: Tile, wanted: number): number {
    return this.shelves.takeStock(shelf, wanted);
  }

  reportMissing(value: number): void {
    this.store.totals.missedSales += value;
  }

  putBack(items: readonly CatalogItem[]): void {
    this.shelves.putBack(items);
  }

  shelvedAt(item: CatalogItem): Category {
    return this.shelves.shelvedAt(item);
  }

  /** Counts couriers who have left, and sends away any whose order could not be made up. */
  record(): void {
    for (const courier of this.couriers) {
      // Everything on the order had sold out, so there is nothing to wait for.
      if (courier.isWaiting && courier.ticket?.state === OrderState.Cancelled) {
        courier.leave(this.store.map, false);
      }
    }
    const gone = this.couriers.filter((each) => each.state === CourierState.Gone);
    if (gone.length === 0) return;
    this.couriers = this.couriers.filter((each) => each.state !== CourierState.Gone);
    const { totals, carPark } = this.store;
    for (const courier of gone) {
      totals.courierWait += courier.waited;
      const { ticket } = courier;
      if (ticket) {
        totals.orderItemsMissing += ticket.missing;
        if (ticket.readyAt !== null) {
          totals.orderReadySeconds += ticket.readyAt - ticket.placedAt;
          totals.ordersReady++;
        }
        this.orders = this.orders.filter((each) => each !== ticket);
      }
      if (courier.collected) {
        totals.collected++;
        totals.deliveryRevenue += courier.orderValue;
        totals.deliveryGoodsCost += courier.orderCost;
      } else {
        totals.cancelled++;
        this.cancel(courier);
        this.store.notice(
          `Courier gave up after ${Math.round(courier.waited / 60)} min: order cancelled`,
        );
      }
      carPark.left(
        { id: courier.id, profile: null },
        { bag: courier.collected, items: courier.collected ? courier.order.length : 0 },
      );
    }
  }

  stats(): DeliveryStats {
    const { totals, clock } = this.store;
    return {
      couriers: totals.couriers,
      collected: totals.collected,
      cancelled: totals.cancelled,
      waiting: this.couriers.filter((each) => each.isWaiting).length,
      avgWaitSeconds: average(totals.courierWait, totals.collected + totals.cancelled),
      revenue: totals.deliveryRevenue,
      inProgress: this.orders.filter(
        (each) => each.placedAt <= clock && each.isOpen && each.state !== OrderState.Ready,
      ).length,
      ready: this.orders.filter((each) => each.state === OrderState.Ready).length,
      itemsMissing: totals.orderItemsMissing,
      avgReadySeconds: average(totals.orderReadySeconds, totals.ordersReady),
    };
  }

  /** Everybody gets the best free place at the collection point, in order of arrival. */
  private assignCollectionSlots(): void {
    const present = this.couriers.filter(
      ({ state }) => state === CourierState.Arriving || state === CourierState.Waiting,
    );
    const taken = new Set(present.map((each) => each.slot));
    for (const courier of present) {
      if (courier.claimed) continue;
      const best = firstFree(taken);
      if (courier.slot >= 0 && courier.slot <= best) continue;
      // Once at the counter there is no reason to shuffle along it.
      if (courier.slot >= 0 && courier.slot < LAYOUT.collection.staff.length) continue;
      taken.delete(courier.slot);
      taken.add(best);
      courier.takeSlot(best, this.store.map);
    }
  }

  /** The goods go back on the shelves, unless whoever is picking or packing them sees to it. */
  private cancel({ order, ticket }: Courier): void {
    if (!ticket) {
      this.shelves.putBack(order);
      return;
    }
    const held = this.staff.some((member) => member.order === ticket);
    if (!held && ticket.state !== OrderState.Cancelled) this.shelves.putBack(ticket.picked);
    ticket.state = OrderState.Cancelled;
  }

  private courierGap(): number {
    const { deliveriesPerHour } = this.store.config;
    return deliveriesPerHour === 0
      ? Infinity
      : randomExponential(this.rng, 3600 / (deliveriesPerHour * this.store.conditions.deliveries));
  }
}
