import { describe, expect, it } from 'vitest';
import {
  CATALOG,
  DEFAULT_CONFIG,
  ECONOMICS,
  GO_BACKS,
  QUEUE,
  STOCK,
  WAREHOUSE,
} from '../../src/data';
import { Customer } from '../../src/sim/Customer';
import type { CustomerWorld } from '../../src/sim/Customer';
import { GoBack, GoBackRun } from '../../src/sim/GoBack';
import { Carried } from '../../src/sim/jobs';
import { Store } from '../../src/sim/Store';
import { Category, CustomerProfile, CustomerState, WalkOut } from '../../src/sim/types';
import type { CatalogItem, Point } from '../../src/sim/types';
import { TileMap } from '../../src/tileMap';

const map = TileMap.createStore(8);

function makeCustomer(profile: CustomerProfile, id = 1): Customer {
  return new Customer({ id, seed: 99, map, enteredAt: 0, profile });
}

function world(walkedOut: WalkOut[] = []): CustomerWorld {
  return {
    map,
    clock: 0,
    chooseCheckout: () => {
      throw new Error('not needed');
    },
    takeStock: (_shelf, wanted) => wanted,
    reportMissing: () => {},
    speedAt: () => 1,
    quickerLane: () => null,
    walkedOut: (_customer, why) => walkedOut.push(why),
  };
}

const item = (category: Category): CatalogItem => {
  const found = CATALOG.find((each) => each.category === category);
  if (!found) throw new Error(`No ${category} in the catalogue`);
  return found;
};

describe('judging a queue', () => {
  it('joins a short queue but not ten people in a slow one', () => {
    const customer = makeCustomer(CustomerProfile.Regular);
    expect(customer.wouldJoin(30, 1)).toBe(true);
    expect(customer.wouldJoin(15 * 60, 12)).toBe(false);
  });

  it('thinks a longer line looks slower, even when the wait is the same', () => {
    const customer = makeCustomer(CustomerProfile.Regular);
    expect(customer.perceivedWait(120, 10)).toBeGreaterThan(customer.perceivedWait(120, 2));
  });

  it('puts up with more the more they would be walking away from', () => {
    const customer = makeCustomer(CustomerProfile.Regular);
    const empty = customer.tolerance;
    customer.picked.push(...Array.from({ length: 20 }, () => item(Category.Grocery)));
    expect(customer.tolerance).toBeCloseTo(empty + 20 * QUEUE.perItem);
    customer.picked.push(...Array.from({ length: 200 }, () => item(Category.Grocery)));
    expect(customer.tolerance).toBeCloseTo(empty + QUEUE.investedMost);
  });

  it('puts up with less in a bad mood', () => {
    const calm = makeCustomer(CustomerProfile.Regular);
    const fedUp = makeCustomer(CustomerProfile.Regular);
    fedUp.irritation = 200;
    expect(fedUp.mood).toBeLessThan(calm.mood);
    expect(fedUp.tolerance).toBeLessThan(calm.tolerance);
  });
});

describe('how long anybody will queue', () => {
  it('never puts up with much more than ten minutes, however full the trolley', () => {
    // UK surveys put the point where shoppers give up at about six minutes.
    for (const profile of Object.values(CustomerProfile)) {
      for (let id = 1; id <= 200; id++) {
        const customer = makeCustomer(profile, id);
        for (let i = 0; i < 80; i++) customer.picked.push(CATALOG[0]);
        expect(customer.tolerance).toBeLessThanOrEqual(13 * 60);
      }
    }
  });

  it('rarely leaves anybody six minutes in a self-checkout queue, even with no tills', () => {
    const waits: number[] = [];
    for (const seed of [1, 2]) {
      const store = new Store({
        selfCheckoutRatio: 1,
        guardians: 3,
        opensAt: 16,
        closesAt: 19,
        seed,
      });
      store.events.on('customerLeft', (metrics) => {
        if (metrics.servedBy) waits.push(metrics.queueSeconds);
      });
      while (!store.finished) store.advance(3600);
    }
    const long = waits.filter((wait) => wait > 6 * 60).length;
    expect(waits.length).toBeGreaterThan(1000);
    expect(long / waits.length).toBeLessThan(0.03);
  });
});

describe('the door', () => {
  it('turns quick-trip shoppers round when the queues look long', () => {
    const why: WalkOut[] = [];
    const lunch = makeCustomer(CustomerProfile.Lunch);
    expect(lunch.glanceFromDoor(30 * 60, 20, world(why))).toBe(true);
    expect(lunch.state).toBe(CustomerState.Leaving);
    expect(lunch.metrics(0)).toMatchObject({ walkedOut: WalkOut.TurnedRound, servedBy: null });
    expect(lunch.picked).toEqual([]);
    expect(why).toEqual([WalkOut.TurnedRound]);
  });

  it('counts what they came for as a sale lost', () => {
    const store = new Store({ customersPerMinute: 0, selfCheckoutRatio: 1, guardians: 0 });
    const lane = store.checkouts[0];
    for (let id = 1000; id < 1030; id++) lane.join(makeCustomer(CustomerProfile.Bulk, id));
    let lost: Customer | null = null;
    for (let id = 1; id < 200 && !lost; id++) {
      const customer = store.spawnCustomer(id);
      if (customer.walkedOutWhy === WalkOut.TurnedRound) lost = customer;
    }
    expect(lost).not.toBeNull();
    const { walkOuts } = store.getStats();
    expect(walkOuts.turnedRound).toBeGreaterThan(0);
    expect(walkOuts.goBacks).toBe(0);
    expect(walkOuts.value).toBeGreaterThanOrEqual(
      lost?.basket.reduce((sum, each) => sum + each.price, 0) ?? Infinity,
    );
  });

  it('lets them in when the queues are short, and never turns a big shop round', () => {
    expect(makeCustomer(CustomerProfile.Lunch).glanceFromDoor(20, 1, world())).toBe(false);
    const bulk = makeCustomer(CustomerProfile.Bulk);
    expect(bulk.glanceFromDoor(60 * 60, 40, world())).toBe(false);
    expect(bulk.state).toBe(CustomerState.WalkingToShelf);
  });
});

describe('go-backs', () => {
  function clearUp(
    goBack: GoBack,
    store: Store,
  ): { returned: number; binned: number; cost: number } {
    const totals = { returned: 0, binned: 0, cost: 0 };
    const run = new GoBackRun([goBack], store.stockroom, {
      returned: (items) => {
        totals.returned += items;
      },
      binned: (items, cost) => {
        totals.binned += items;
        totals.cost += cost;
      },
    });
    expect(goBack.claimed).toBe(true);
    expect(run.carried).toBeNull();
    const position: Point = { ...store.map.posts[0] };
    let carried = false;
    let done = false;
    for (let t = 0; t < 600 && !done; t += 0.1) {
      done = run.update(position, 0.1, store.map);
      if (run.carried === Carried.Basket) carried = true;
    }
    expect(done).toBe(true);
    expect(carried).toBe(true);
    expect(goBack.collected).toBe(true);
    expect(run.load).toBe(0);
    return totals;
  }

  it('puts food that keeps back on the shelf and bins chilled and frozen food', () => {
    const store = new Store({ customersPerMinute: 0 });
    const groceryShelves = store.map.shelves.filter((s) => s.category === Category.Grocery);
    for (const shelf of groceryShelves) shelf.stock = 0;
    const items = [
      item(Category.Grocery),
      item(Category.Grocery),
      item(Category.Dairy),
      item(Category.Frozen),
    ];
    const goBack = new GoBack(1, store.map.besidePoint(store.map.posts[0]), items, false, 0);
    const { returned, binned, cost } = clearUp(goBack, store);
    expect(returned).toBe(2);
    expect(binned).toBe(2);
    const wasted = items.slice(2).reduce((sum, each) => sum + each.price, 0);
    expect(cost).toBeCloseTo(wasted * (1 - ECONOMICS.grossMargin));
    expect(groceryShelves.reduce((sum, shelf) => sum + shelf.stock, 0)).toBe(2);
  });

  it('sends what will not fit on a full shelf to the stockroom', () => {
    const store = new Store({ customersPerMinute: 0 });
    for (const shelf of store.map.shelves) shelf.stock = STOCK.shelfCapacity;
    const before = store.stockroom.items.ambient;
    const goBack = new GoBack(
      1,
      store.map.besidePoint(store.map.posts[0]),
      [item(Category.Grocery)],
      false,
      0,
    );
    expect(clearUp(goBack, store).returned).toBe(1);
    expect(store.stockroom.items.ambient).toBe(Math.min(WAREHOUSE.capacity.ambient, before + 1));
  });
});

describe('gathering go-backs', () => {
  it('fetches nearby baskets in the same trip, up to a cageful', () => {
    const store = new Store({ customersPerMinute: 0 });
    const spot = store.map.besidePoint(store.map.posts[0]);
    const basket = (id: number, count: number): GoBack =>
      new GoBack(
        id,
        spot,
        Array.from({ length: count }, () => item(Category.Grocery)),
        false,
        0,
      );
    const near = [basket(1, 10), basket(2, 10), basket(3, GO_BACKS.cageItems)];
    store.goBacks.push(...near);
    const run = store.claimGoBack();
    expect(run?.goBacks).toEqual([near[0], near[1]]);
    expect(near[2].claimed).toBe(false);
    expect(store.claimGoBack()?.goBacks).toEqual([near[2]]);
    expect(store.claimGoBack()).toBeNull();
  });
});

describe('in a busy store', () => {
  // Opens at midday, so that the store is busy from the start.
  const busy = { opensAt: 12, customersPerMinute: 16, guardians: 1 };

  it('loses more custom to walk-outs with self-checkouts than with tills', () => {
    const walkOuts = (selfCheckoutRatio: number): number => {
      const store = new Store({ ...busy, selfCheckoutRatio });
      store.advance(3600);
      const { balked, reneged, turnedRound } = store.getStats().walkOuts;
      return balked + reneged + turnedRound;
    };
    expect(walkOuts(1)).toBeGreaterThan(walkOuts(0) * 2);
  });

  it('leaves shopping behind, which staff clear up once it quietens down', () => {
    const store = new Store({ ...busy, selfCheckoutRatio: 0.5 });
    store.advance(3600);
    const during = store.getStats().walkOuts;
    expect(during.balked + during.reneged).toBeGreaterThan(0);
    expect(during.goBacks).toBeGreaterThan(0);
    expect(during.value).toBeGreaterThan(0);

    store.config.customersPerMinute = 0;
    store.advance(1800);
    const after = store.getStats().walkOuts;
    expect(after.onFloor).toBe(0);
    expect(after.itemsReturned + after.itemsBinned).toBeGreaterThan(0);
    expect(after.binnedCost).toBeGreaterThan(0);
    expect(after.staffSeconds).toBeGreaterThan(0);
  });

  it('puts people who give up on a queue off coming back far more than people who were served', () => {
    const store = new Store({ ...busy, selfCheckoutRatio: 0.5 });
    store.advance(3600);
    const lostShare = (group: typeof store.departures): number =>
      group.filter((each) => each.wontReturn).length / group.length;
    const gaveUp = store.departures.filter(
      (each) => each.walkedOut === WalkOut.Balked || each.walkedOut === WalkOut.Reneged,
    );
    const served = store.departures.filter((each) => each.servedBy !== null);
    expect(gaveUp.length).toBeGreaterThan(20);
    expect(lostShare(gaveUp)).toBeGreaterThan(lostShare(served) * 2);
    expect(store.getStats().walkOuts.futureSpendLost).toBeGreaterThan(0);
  });

  it('moves people to a quicker queue now and then', () => {
    // Over two seeds: in any one busy hour it may not happen at all.
    let switched = 0;
    for (const seed of [1, DEFAULT_CONFIG.seed]) {
      const store = new Store({ ...busy, seed, selfCheckoutRatio: 0.5, guardians: 2 });
      store.advance(3600);
      switched += store.getStats().walkOuts.switched;
      expect(store.departures.every((each) => each.switches <= QUEUE.switchesMost)).toBe(true);
    }
    expect(switched).toBeGreaterThan(0);
  });
});
