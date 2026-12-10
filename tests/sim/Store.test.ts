import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CONFIG,
  ECONOMICS,
  FUEL,
  LANE_COUNT,
  MAX_ZOOM,
  MIN_ZOOM,
  SITE,
  TIMING,
  TRADING,
  WAREHOUSE,
} from '../../src/data';
import { Store } from '../../src/sim/Store';
import { footfallAt, runStart, tradingSeconds } from '../../src/sim/day';
import { CheckoutKind, CheckoutPhase, CustomerProfile } from '../../src/sim/types';
import { screenToWorld, unproject } from '../../src/utils';

describe('clock', () => {
  it('starts with the default configuration', () => {
    expect(new Store().config).toEqual(DEFAULT_CONFIG);
  });

  it('advances in fixed ticks and keeps the remainder for next time', () => {
    const store = new Store();
    store.advance(0.25);
    expect(store.clock).toBeCloseTo(0.2);
    store.advance(0.05);
    expect(store.clock).toBeCloseTo(0.3);
  });

  it('stops at closing time when the store is empty, and says so once', () => {
    const store = new Store({ customersPerMinute: 0, opensAt: 7, closesAt: 8 });
    const finished = vi.fn();
    store.events.on('finished', finished);
    store.advance(3000);
    store.advance(3000);
    expect(store.clock).toBeCloseTo(tradingSeconds(store.config));
    expect(store.getStats().finished).toBe(true);
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('gives the same result however the time is sliced', () => {
    const whole = new Store();
    const sliced = new Store();
    whole.advance(600);
    for (let i = 0; i < 2400; i++) sliced.advance(0.25);
    expect(sliced.getStats()).toEqual(whole.getStats());
  });
});

describe('arrivals', () => {
  it('follows the footfall through the day, at the configured rate at the busiest time', () => {
    const store = new Store({ customersPerMinute: 10, changeableWeather: false });
    const byHour: number[] = Array.from({ length: 24 }, () => 0);
    store.events.on('customerEntered', () => {
      byHour[Math.floor(store.timeOfDay / 3600)]++;
    });
    store.advance(24 * 3600);
    expect(store.finished).toBe(true);
    let expected = 0;
    for (let t = runStart(store.config); t < store.config.closesAt * 3600; t += 60) {
      expected += 10 * footfallAt(t, store.config);
    }
    const total = byHour.reduce((sum, each) => sum + each, 0);
    expect(total).toBeGreaterThan(expected * 0.9);
    expect(total).toBeLessThan(expected * 1.1);
    expect(byHour[12]).toBeGreaterThan(byHour[7] * 2);
    expect(byHour[17]).toBeGreaterThan(byHour[20] * 2);
    // Nobody gets in before the doors open or after they shut.
    expect(byHour[6] + byHour[22] + byHour[23]).toBe(0);
  });

  it('spawns nobody at a rate of zero', () => {
    const store = new Store({ customersPerMinute: 0 });
    store.advance(600);
    expect(store.getStats().totalCustomers).toBe(0);
  });

  it('sends in the same people whatever the checkout mix is', () => {
    const people = (selfCheckoutRatio: number): string[] => {
      const store = new Store({ opensAt: 12, selfCheckoutRatio });
      store.advance(TRADING.before + 60);
      return store.customers.map(
        (each) => `${each.enteredAt} ${each.profile} ${each.basket.map((item) => item.id).join()}`,
      );
    };
    expect(people(0).length).toBeGreaterThan(3);
    expect(people(1)).toEqual(people(0));
  });
});

describe('queues', () => {
  function shopper(store: Store, profile: CustomerProfile) {
    for (;;) {
      const customer = store.spawnCustomer();
      if (customer.profile === profile) return customer;
    }
  }

  it('spreads customers out instead of stacking them in one lane', () => {
    const store = new Store({ customersPerMinute: 0, selfCheckoutRatio: 0 });
    for (let i = 0; i < LANE_COUNT; i++) {
      const customer = shopper(store, CustomerProfile.Lunch);
      store.chooseCheckout(customer).join(customer);
    }
    expect(Math.max(...store.checkouts.map((checkout) => checkout.queue.length))).toBeLessThan(4);
  });

  it('feeds every self-checkout from the one queue', () => {
    const store = new Store({
      opensAt: 12,
      customersPerMinute: 12,
      selfCheckoutRatio: 1,
      guardians: 4,
    });
    expect(new Set(store.checkouts.map((checkout) => checkout.line)).size).toBe(1);
    store.advance(1800);
    for (const checkout of store.checkouts) expect(checkout.busySeconds).toBeGreaterThan(0);
  });

  it('sends big baskets to manned lanes when there are any', () => {
    const mixed = new Store({ customersPerMinute: 0, selfCheckoutRatio: 0.9 });
    expect(mixed.chooseCheckout(shopper(mixed, CustomerProfile.Bulk)).kind).toBe(
      CheckoutKind.Manned,
    );
    const selfOnly = new Store({ customersPerMinute: 0, selfCheckoutRatio: 1 });
    expect(selfOnly.chooseCheckout(shopper(selfOnly, CustomerProfile.Bulk)).kind).toBe(
      CheckoutKind.Self,
    );
  });

  it('loses customers when demand far exceeds capacity', () => {
    const store = new Store({
      opensAt: 12,
      customersPerMinute: 25,
      selfCheckoutRatio: 1,
      guardians: 1,
    });
    store.advance(3600);
    expect(store.getStats().customersAbandoned).toBeGreaterThan(50);
  });
});

describe('food to go', () => {
  it('changes where lunch is found, not who comes or what they buy', () => {
    const baskets = (foodToGo: boolean): string[] => {
      const store = new Store({ opensAt: 12, foodToGo });
      store.advance(TRADING.before + 60);
      return store.customers.map((each) => each.basket.map((item) => item.id).join());
    };
    expect(baskets(true).length).toBeGreaterThan(3);
    expect(baskets(false)).toEqual(baskets(true));
  });

  it('gets lunch shoppers out of the store sooner', () => {
    const lunchTrip = (foodToGo: boolean): number => {
      const store = new Store({ foodToGo, guardians: 3 });
      store.advance(3600);
      const trips = store.departures.filter((each) => each.profile === CustomerProfile.Lunch);
      return trips.reduce((sum, each) => sum + each.timeInStore, 0) / trips.length;
    };
    expect(lunchTrip(true)).toBeLessThan(lunchTrip(false));
  });
});

describe('guardians', () => {
  it('answer calls and unlock the lane', () => {
    const store = new Store({ selfCheckoutRatio: 1, guardians: 3 });
    const errors = vi.fn();
    const arrivals = vi.fn();
    store.events.on('error', errors);
    store.events.on('guardianArrival', arrivals);
    store.advance(1800);
    const { interventions } = store.getStats();
    expect(interventions).toBeGreaterThan(10);
    expect(arrivals.mock.calls.length).toBeGreaterThanOrEqual(interventions);
    expect(errors.mock.calls.length).toBeGreaterThanOrEqual(arrivals.mock.calls.length);
  });

  it('are replaced by a slow manager when none are on shift, so lanes never stay locked', () => {
    const store = new Store({ selfCheckoutRatio: 1, guardians: 0, customersPerMinute: 4 });
    const lockedFor = store.checkouts.map(() => 0);
    let longest = 0;
    for (let second = 0; second < 1800; second++) {
      store.advance(1);
      store.checkouts.forEach((checkout, lane) => {
        lockedFor[lane] = checkout.phase === CheckoutPhase.Help ? lockedFor[lane] + 1 : 0;
        longest = Math.max(longest, lockedFor[lane]);
      });
    }
    expect(longest).toBeGreaterThan(100);
    // The manager's delay plus the longest job, which is dealing with a suspect.
    expect(longest).toBeLessThan(TIMING.noGuardianDelay + TIMING.suspicionHelp[1] + 5);
  });
});

describe('getStats', () => {
  it('accounts for every customer', () => {
    const store = new Store({ customersPerMinute: 20 });
    store.advance(2400);
    const stats = store.getStats();
    expect(stats.customersServed).toBeGreaterThan(0);
    // Anybody taken ill leaves in an ambulance, and is counted as neither.
    const { customersServed, customersAbandoned, customersInStore, medical } = stats;
    expect(customersServed + customersAbandoned + customersInStore + medical.customersIll).toBe(
      stats.totalCustomers,
    );
    expect(stats.lanes.self.served + stats.lanes.manned.served).toBe(stats.customersServed);
    expect(store.departures).toHaveLength(stats.customersServed + stats.customersAbandoned);
  });

  it('charges for staff and machines by the hour, busy or not', () => {
    const store = new Store({
      customersPerMinute: 0,
      deliveriesPerHour: 0,
      selfCheckoutRatio: 0.5,
      guardians: 2,
    });
    store.advance(3600);
    const stats = store.getStats();
    const guardians = 2 * ECONOMICS.guardianPerHour;
    const security = ECONOMICS.securityPerHour;
    const warehouse = WAREHOUSE.staff * ECONOMICS.warehousePerHour;
    // Filling shelves is paid at the lower shop-floor rate: the shelf fillers all the time, and
    // cashiers for the time they spend away from their tills doing it.
    const fillers = DEFAULT_CONFIG.shelfFillers;
    const floorHours = stats.wages.shopFloor / ECONOMICS.shopFloorPerHour - fillers;
    expect(floorHours).toBeGreaterThanOrEqual(0);
    const tills = (8 - floorHours) * ECONOMICS.cashierPerHour;
    // And somebody is always on the petrol station kiosk.
    const kiosk = ECONOMICS.cashierPerHour;
    const orders = DEFAULT_CONFIG.orderStaff * ECONOMICS.shopFloorPerHour;
    expect(stats.wages.orders).toBeCloseTo(orders);
    const labour =
      tills + stats.wages.shopFloor + guardians + security + warehouse + orders + kiosk;
    const fuel = stats.fuel.litres * FUEL.marginPerLitre;
    const equipment = 8 * ECONOMICS.selfCheckoutPerHour;
    expect(stats.totalGuardianCost).toBeCloseTo(guardians);
    expect(stats.totalLaborCost).toBeCloseTo(labour);
    expect(stats.totalSecurityCost).toBeCloseTo(security);
    expect(stats.netProfit).toBeCloseTo(-labour - equipment - stats.totalShrinkage - stats.totalOverheads + fuel);
  });

  it('derives net profit from goods cost, labour, equipment, shrinkage, overheads and fuel', () => {
    const store = new Store();
    store.advance(1800);
    const stats = store.getStats();
    expect(stats.totalRevenue).toBeGreaterThan(0);
    expect(stats.netProfit).toBeCloseTo(
      stats.totalRevenue -
        stats.totalGoodsCost -
        stats.totalLaborCost -
        stats.totalEquipmentCost -
        stats.totalCommission -
        stats.totalShrinkage -
        stats.walkOuts.binnedCost -
        stats.incidents.writtenOffCost +
        stats.fuel.litres * FUEL.marginPerLitre +
        stats.totalPromoSupplierFunded -
        stats.totalOverheads,
    );
  });
});

describe('reset', () => {
  it('replays the same run exactly', () => {
    const store = new Store();
    store.advance(900);
    const first = store.getStats();
    store.reset();
    expect(store.getStats()).toMatchObject({ clockSeconds: 0, totalCustomers: 0, totalRevenue: 0 });
    store.advance(900);
    expect(store.getStats()).toEqual(first);
  });

  it('applies new settings and keeps the camera', () => {
    const store = new Store();
    store.centreOn({ x: 100, y: 200 });
    store.reset({ selfCheckoutRatio: 0.25, guardians: 4 });
    expect(store.getStats().lanes.self.lanes).toBe(4);
    expect(store.guardians).toHaveLength(4);
    expect(store.camera).toMatchObject({ x: 100, y: 200 });
  });
});

describe('camera', () => {
  const viewport = { width: 800, height: 600 };

  it('limits the zoom', () => {
    const store = new Store();
    store.zoomTo(99, { x: 0, y: 0 }, viewport);
    expect(store.camera.zoom).toBe(MAX_ZOOM);
    store.zoomTo(0, { x: 0, y: 0 }, viewport);
    expect(store.camera.zoom).toBe(MIN_ZOOM);
  });

  it('keeps the point under the cursor still while zooming', () => {
    const store = new Store();
    const cursor = { x: 500, y: 200 };
    const before = screenToWorld(cursor, store.camera, viewport);
    store.zoomTo(2, cursor, viewport);
    const after = screenToWorld(cursor, store.camera, viewport);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('never moves off the site', () => {
    const store = new Store();
    store.panBy(1e6, 1e6);
    const { x, y } = unproject(store.camera);
    expect(x).toBeGreaterThanOrEqual(SITE.left - 1e-9);
    expect(x).toBeLessThanOrEqual(SITE.right + 1e-9);
    expect(y).toBeGreaterThanOrEqual(SITE.top - 1e-9);
    expect(y).toBeLessThanOrEqual(SITE.bottom + 1e-9);
  });

  it('pans with the drag, scaled by the zoom', () => {
    const store = new Store();
    store.camera.zoom = 2;
    const { x, y } = store.camera;
    store.panBy(40, -20);
    expect(store.camera).toMatchObject({ x: x - 20, y: y + 10 });
  });
});
