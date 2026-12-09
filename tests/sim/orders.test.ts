import { describe, expect, it } from 'vitest';
import { DELIVERY, ECONOMICS, TRADING } from '../../src/data';
import { OrderStaffState, OrderState } from '../../src/sim/Orders';
import type { AppOrder } from '../../src/sim/Orders';
import { Store } from '../../src/sim/Store';
import { GuardianState } from '../../src/sim/types';
import type { SimConfig } from '../../src/sim/types';

/** Runs an hour of trading, second by second, calling `each` as it goes. */
function trade(config: Partial<SimConfig>, each: (store: Store) => void = () => {}): Store {
  const store = new Store({ customersPerMinute: 4, deliveriesPerHour: 20, ...config });
  for (let second = 0; second < TRADING.before + 3600; second++) {
    store.advance(1);
    each(store);
  }
  return store;
}

describe('app orders', () => {
  it('come in before the courier, and are picked, packed and bagged before they are handed over', () => {
    const seen = new Map<AppOrder, Set<OrderState>>();
    const store = trade({}, ({ orders, couriers, clock }) => {
      for (const order of orders) seen.set(order, (seen.get(order) ?? new Set()).add(order.state));
      for (const courier of couriers) {
        if (courier.ticket) expect(courier.ticket.placedAt).toBeLessThan(clock);
      }
    });
    const collected = [...seen].filter(([order]) => order.state === OrderState.Collected);
    expect(collected.length).toBeGreaterThan(5);
    for (const [, states] of collected) {
      for (const state of [OrderState.Picking, OrderState.Packing, OrderState.Ready]) {
        expect(states.has(state)).toBe(true);
      }
    }
    expect(store.getStats().deliveries.collected).toBe(collected.length);
  });

  it('are handed over at the desk, never by a guardian', () => {
    let handovers = 0;
    trade({}, ({ orderStaff, guardians }) => {
      const [desk] = orderStaff;
      if (desk.state === OrderStaffState.HandingOver) {
        handovers++;
        expect(desk.courier?.ticket?.state).toBe(OrderState.Ready);
      }
      for (const guardian of guardians) expect(guardian.state).not.toBe(GuardianState.HandingOver);
    });
    expect(handovers).toBeGreaterThan(0);
  });

  it('keep the desk at the counter while somebody else picks, unless they are on their own', () => {
    const pickedByDesk = (orderStaff: number): boolean => {
      let picked = false;
      trade({ orderStaff }, (store) => {
        if (store.orderStaff[0].state === OrderStaffState.Picking) picked = true;
      });
      return picked;
    };
    expect(pickedByDesk(2)).toBe(false);
    expect(pickedByDesk(1)).toBe(true);
  });

  it('take what they pick off the shelves, and leave off what has sold out', () => {
    const store = new Store({
      customersPerMinute: 0,
      deliveriesPerHour: 30,
      foodToGo: false,
      lorriesPerHour: 0,
    });
    // Staff only move stock between the back and the shelves, so only picking takes it away.
    const inStore = (): number =>
      store.map.shelves.reduce((sum, shelf) => sum + shelf.stock, 0) +
      store.stockroom.items.ambient +
      store.stockroom.items.frozen;
    const before = inStore();
    const bagged = new Set<number>();
    while (store.clock < TRADING.before + 3600) {
      store.advance(1);
      for (const order of store.orders) {
        if (order.state === OrderState.Ready && !bagged.has(order.id)) {
          bagged.add(order.id);
          expect(order.picked.length + order.missing).toBe(order.items.length);
        }
      }
    }
    expect(store.getStats().deliveries.collected).toBeGreaterThan(10);
    expect(before - inStore()).toBeGreaterThanOrEqual(bagged.size);

    // With nothing on the shelves or in the back, there is nothing to send.

    const empty = new Store({
      customersPerMinute: 0,
      deliveriesPerHour: 30,
      foodToGo: false,
      lorriesPerHour: 0,
    });
    for (const shelf of empty.map.shelves) shelf.stock = 0;
    for (const section of ['ambient', 'frozen'] as const) empty.stockroom.items[section] = 0;
    empty.advance(TRADING.before + 3600);
    const none = empty.getStats().deliveries;
    expect(none.collected).toBe(0);
    expect(none.itemsMissing).toBeGreaterThan(0);
    expect(none.cancelled).toBeGreaterThan(0);
  });

  it('get ready sooner, and keep couriers waiting less, with more staff', () => {
    const busy = (orderStaff: number) =>
      trade({ orderStaff, deliveriesPerHour: 30 }).getStats().deliveries;
    const one = busy(1);
    const three = busy(3);
    expect(three.avgReadySeconds).toBeLessThan(one.avgReadySeconds);
    expect(three.avgWaitSeconds).toBeLessThan(one.avgWaitSeconds);
  });

  it('are paid for at the shop-floor rate, and fall back to the guardians with no staff', () => {
    const store = new Store({ customersPerMinute: 0, orderStaff: 3 });
    store.advance(3600);
    expect(store.getStats().wages.orders).toBeCloseTo(3 * ECONOMICS.shopFloorPerHour);

    let guardianHandovers = 0;
    const without = trade({ orderStaff: 0 }, ({ guardians }) => {
      if (guardians.some((each) => each.state === GuardianState.HandingOver)) guardianHandovers++;
    });
    expect(without.orders).toHaveLength(0);
    expect(without.getStats().deliveries.collected).toBeGreaterThan(0);
    expect(guardianHandovers).toBeGreaterThan(0);
  });

  it('come in no later than their courier can still reach the store before closing', () => {
    const store = new Store({ deliveriesPerHour: 30, opensAt: 7, closesAt: 9 });
    const placed = new Set<AppOrder>();
    while (!store.finished) {
      store.advance(10);
      for (const order of store.orders) placed.add(order);
    }
    const closing = 2 * 3600 + TRADING.before;
    expect(placed.size).toBeGreaterThan(20);
    for (const order of placed) {
      expect(order.placedAt).toBeGreaterThanOrEqual(TRADING.before);
      expect(order.placedAt).toBeLessThan(closing - DELIVERY.lead[0]);
    }
  });
});
