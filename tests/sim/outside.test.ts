import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  ECONOMICS,
  LANE_COUNT,
  SHOP_WIDTH,
  TRADING,
  WAREHOUSE,
} from '../../src/data';
import { conditionsFor } from '../../src/sim/conditions';
import { Customer } from '../../src/sim/Customer';
import { forecast } from '../../src/sim/forecast';
import { Store } from '../../src/sim/Store';
import {
  Category,
  CheckoutKind,
  CourierState,
  CustomerProfile,
  GuardianState,
  PalletLoad,
  Season,
  StoreEvent,
  VehicleKind,
  WarehouseState,
  Weather,
} from '../../src/sim/types';
import type { SimConfig, StoreStats } from '../../src/sim/types';
import { LAYOUT } from '../../src/tileMap';

function run(config: Partial<SimConfig>, minutes = 60): StoreStats {
  // Opens at midday, so that the store is busy from the start.
  const store = new Store({ opensAt: 12, ...config });
  store.advance(minutes * 60);
  return store.getStats();
}

describe('couriers', () => {
  it('are all accounted for, and bring in money less commission', () => {
    const store = new Store({ deliveriesPerHour: 40, guardians: 2 });
    store.advance(3600);
    const { deliveries, totalCommission } = store.getStats();
    expect(deliveries.couriers).toBeGreaterThan(25);
    expect(deliveries.collected).toBeGreaterThan(20);
    expect(deliveries.collected + deliveries.cancelled + store.couriers.length).toBe(
      deliveries.couriers,
    );
    expect(totalCommission).toBeGreaterThan(0);
    expect(totalCommission).toBeLessThan(deliveries.revenue);
  });

  it('with no order staff, get their order from a guardian, who is then not at the machines', () => {
    const store = new Store({ deliveriesPerHour: 40, orderStaff: 0 });
    let served = 0;
    for (let second = 0; second < 3600; second++) {
      store.advance(1);
      const [guardian] = store.guardians;
      if (guardian.state !== GuardianState.HandingOver) continue;
      served++;
      expect(guardian.request).toBeNull();
      expect(guardian.courier?.state).toBe(CourierState.Waiting);
    }
    expect(served).toBeGreaterThan(300);
  });

  it('with no order staff, still get served, slowly, when no guardian is on shift', () => {
    const { deliveries } = run({ guardians: 0, orderStaff: 0, deliveriesPerHour: 20 });
    expect(deliveries.collected).toBeGreaterThan(0);
    expect(deliveries.avgWaitSeconds).toBeGreaterThan(120);
  });
});

describe('tempers', () => {
  it('fray when people are kept waiting, and hardly ever when they are not', () => {
    const calm = run({ selfCheckoutRatio: 0.25, guardians: 3, customersPerMinute: 5 });
    const busy = run({ selfCheckoutRatio: 1, guardians: 1, customersPerMinute: 14 });
    expect(busy.tempers.rows).toBeGreaterThan(calm.tempers.rows + 5);
    expect(busy.tempers.stormedOut).toBeGreaterThan(calm.tempers.stormedOut);
  });

  it('never leave the self-checkouts without a guardian', () => {
    const store = new Store({ selfCheckoutRatio: 1, customersPerMinute: 14, guardians: 2 });
    let away = 0;
    for (let i = 0; i < 3600; i++) {
      store.advance(1);
      const off = store.guardians.filter((each) => each.state === GuardianState.CoolingOff);
      expect(off.length).toBeLessThan(2);
      away += off.length;
    }
    expect(away).toBeGreaterThan(0);
  });

  it('never close the last lane', () => {
    const store = new Store({ selfCheckoutRatio: 0, customersPerMinute: 25, guardians: 0 });
    for (let i = 0; i < 360; i++) {
      store.advance(10);
      expect(store.checkouts.some((each) => each.accepting)).toBe(true);
    }
    expect(store.checkouts).toHaveLength(LANE_COUNT);
  });
});

describe('stockroom', () => {
  it('is filled by lorries that are unloaded and leave with their empties', () => {
    const store = new Store({ customersPerMinute: 0, deliveriesPerHour: 0, lorriesPerHour: 1 });
    const inBack = (): number => store.stockroom.items.ambient + store.stockroom.items.frozen;
    let before = 0;
    const loads = new Set<PalletLoad>();
    for (let i = 0; i < 2400; i++) {
      store.advance(1);
      if (store.lorry?.docked && before === 0) before = inBack();
      for (const worker of store.warehouseWorkers) loads.add(worker.load);
    }
    expect(loads).toEqual(
      new Set([PalletLoad.None, PalletLoad.Frozen, PalletLoad.Full, PalletLoad.Empties]),
    );
    expect(store.getStats().lorriesUnloaded).toBe(1);
    expect(store.lorry).toBeNull();
    // Some of it goes straight out to shelves that were low when the store opened.
    const delivered = inBack() - before;
    expect(delivered).toBeGreaterThan((WAREHOUSE.palletSize * WAREHOUSE.palletsPerLorry) / 2);
    expect(store.carPark.vehicles.some((each) => each.kind === VehicleKind.Lorry)).toBe(false);
  });

  it('keeps its team busy between lorries: cleaning, mopping up and making up cages', () => {
    const store = new Store({ lorriesPerHour: 0 });
    const seen = new Map<WarehouseState, number>();
    for (let i = 0; i < 3600; i++) {
      store.advance(1);
      const team = store.warehouseWorkers.filter((worker) => !worker.onShopFloor);
      for (const { state } of team) seen.set(state, (seen.get(state) ?? 0) + 1);
    }
    for (const job of [
      WarehouseState.Cleaning,
      WarehouseState.Mopping,
      WarehouseState.MakingUpCage,
    ]) {
      expect(seen.get(job) ?? 0).toBeGreaterThan(60);
    }
    expect(seen.get(WarehouseState.Idle) ?? 0).toBeLessThan(120);
    const { spills, spillsMopped } = store.getStats();
    expect(spillsMopped).toBeGreaterThan(0);
    expect(spillsMopped + store.spills.length).toBe(spills);
  });

  it('keeps frozen goods apart', () => {
    const store = new Store({ lorriesPerHour: 0 });
    store.stockroom.take(Category.Frozen, Infinity);
    for (const shelf of store.map.shelves) {
      if (shelf.category === Category.Frozen) shelf.stock = 0;
    }
    store.advance(1800);
    const frozen = store.map.shelves.filter((each) => each.category === Category.Frozen);
    expect(frozen.every((shelf) => shelf.stock === 0)).toBe(true);
    expect(store.getStats().stockroomFill).toBeLessThan(WAREHOUSE.openingFill);
  });

  it('runs out without lorries, and then so do the shelves', () => {
    const none = run({ lorriesPerHour: 0, selfCheckoutRatio: 0.25 }, 180);
    const some = run({ lorriesPerHour: 3, selfCheckoutRatio: 0.25 }, 180);
    expect(none.stockroomFill).toBeLessThan(0.02);
    expect(none.missedSales).toBeGreaterThan(some.missedSales);
  });
});

describe('outside', () => {
  it('brings people to the door on time and takes them away again', () => {
    const store = new Store({ opensAt: 12, deliveriesPerHour: 30 });
    const seen = new Set<VehicleKind>();
    let nearDoor = 0;
    let entered = 0;
    // Two seconds back: somebody who reaches the door on the last tick of one second goes in on
    // the first tick of the next, by when they are no longer outside.
    let before = new Map<number, number>();
    let earlier = new Map<number, number>();
    store.events.on('customerEntered', ({ id }) => {
      entered++;
      if (Math.min(before.get(id) ?? Infinity, earlier.get(id) ?? Infinity) < 6) nearDoor++;
    });
    for (let i = 0; i < 3600; i++) {
      const { walkers, vehicles } = store.carPark;
      earlier = before;
      before = new Map(
        walkers.map(({ id, position }) => [id, Math.hypot(position.x - 4.7, position.y - 32.2)]),
      );
      for (const { kind } of vehicles) seen.add(kind);
      const bays = vehicles.map((each) => each.bay).filter((bay) => bay !== null);
      if (new Set(bays).size !== bays.length) throw new Error('Two vehicles in one bay');
      store.advance(1);
    }
    expect(nearDoor / entered).toBeGreaterThan(0.9);
    // Tankers only come when the petrol station runs low (see forecourt.test.ts), and ambulances
    // only when somebody is taken ill (see medical.test.ts).
    const rare: VehicleKind[] = [VehicleKind.Tanker, VehicleKind.Ambulance];
    const expected = Object.values(VehicleKind).filter((kind) => !rare.includes(kind));
    expect(seen).toEqual(new Set(expected));
  });

  it('does not jam, even when very busy', () => {
    const store = new Store({
      opensAt: 12,
      customersPerMinute: 25,
      guardians: 4,
      selfCheckoutRatio: 0.5,
    });
    store.advance(3600);
    store.config.customersPerMinute = 0;
    store.advance(1800);
    const atTheStop = (): number => store.carPark.walkers.filter((each) => each.waitsForBus).length;
    const queued = atTheStop();
    store.advance(1200);
    const { vehicles, walkers } = store.carPark;
    const here = new Set(store.customers.map((each) => each.id));
    const left = vehicles.filter((each) => each.owner !== null && each.owner > 0);
    expect(left.filter((each) => !here.has(each.owner ?? 0)).length).toBeLessThan(6);
    // A busy hour leaves a crowd at the bus stop, which each bus whittles down.
    expect(walkers.filter((each) => !each.waitsForBus).length).toBeLessThan(10);
    expect(atTheStop()).toBeLessThan(Math.max(1, queued));
  });

  it('lets nobody in who is still parking', () => {
    const store = new Store({ opensAt: 12, customersPerMinute: 15 });
    store.events.on('customerEntered', ({ id }) => {
      const car = store.carPark.vehicles.find((each) => each.owner === id);
      if (car) expect(car.legs).toHaveLength(0);
    });
    store.advance(1800);
    expect(store.getStats().traffic.parked).toBeGreaterThan(50);
  });

  it('holds customers up, and loses some, when too many drive here at once', () => {
    const quiet = run({ customersPerMinute: 5 }).traffic;
    const busy = run({ customersPerMinute: 25 }).traffic;
    expect(quiet.turnedAway + quiet.drovePast).toBe(0);
    expect(quiet.avgDelaySeconds).toBeLessThan(10);
    // Most now see the 'Car park full' sign and drive on, rather than give up after queuing.
    expect(busy.turnedAway + busy.drovePast).toBeGreaterThan(20);
    // Less than when everybody queued on the road for a space, but still held up.
    expect(busy.avgDelaySeconds).toBeGreaterThan(quiet.avgDelaySeconds + 10);
  });

  it('holds traffic up behind a bus', () => {
    const store = new Store({ opensAt: 12, customersPerMinute: 15 });
    let stuck = 0;
    for (let i = 0; i < 3600; i++) {
      store.advance(1);
      const { vehicles } = store.carPark;
      const bus = vehicles.find((each) => each.kind === VehicleKind.Bus && each.stopped);
      if (bus && vehicles.some((each) => each.waited > 3 && each.x < bus.x)) stuck++;
    }
    expect(stuck).toBeGreaterThan(5);
  });
});

describe('buses and taxis', () => {
  it('wait while people get on and off one at a time, and then take them away', () => {
    const store = new Store({ customersPerMinute: 15, guardians: 3, changeableWeather: false });
    const { carPark } = store;
    let boarding = 0;
    for (let i = 0; i < 36000; i++) {
      const before = new Map(carPark.walkers.map((each) => [each, each.boards]));
      const buses = carPark.tookBus;
      store.advance(0.1);
      expect(carPark.tookBus - buses).toBeLessThanOrEqual(1);
      const here = new Set(carPark.walkers);
      for (const [walker, vehicle] of before) {
        if (!walker.gettingIn || !vehicle) continue;
        boarding++;
        // Nobody vanishes from the pavement: they reach the door of something that has stopped.
        if (here.has(walker)) {
          expect(vehicle.stopped).toBe(true);
          continue;
        }
        expect(Math.abs(walker.position.x - vehicle.x)).toBeLessThan(4.5);
        expect(Math.abs(walker.position.y - vehicle.y)).toBeLessThan(1.6);
        expect(vehicle.aboard).toBeGreaterThan(0);
      }
    }
    expect(boarding).toBeGreaterThan(0);
    const { tookBus, tookTaxi } = store.getStats().traffic;
    expect(tookBus).toBeGreaterThan(10);
    expect(tookTaxi).toBeGreaterThan(3);
  });
});

describe('pace', () => {
  const averageSpeed = (profile: CustomerProfile, season = Season.Normal): number => {
    const store = new Store({ customersPerMinute: 0, season });
    const people = Array.from({ length: 300 }, () => store.spawnCustomer());
    const speeds = people.filter((each) => each.profile === profile).map((each) => each.speed);
    return speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
  };

  it('depends on who it is and the time of year', () => {
    const { Lunch, Regular, Bulk } = CustomerProfile;
    expect(averageSpeed(Lunch)).toBeGreaterThan(averageSpeed(Regular) * 1.2);
    expect(averageSpeed(Regular)).toBeGreaterThan(averageSpeed(Bulk));
    expect(averageSpeed(Regular, Season.Christmas)).toBeGreaterThan(averageSpeed(Regular) * 1.1);
  });

  it('changes during a visit', () => {
    const store = new Store({ customersPerMinute: 0 });
    let customer = store.spawnCustomer();
    while (customer.profile !== CustomerProfile.Bulk) customer = store.spawnCustomer();
    const before = customer.speed;
    customer.itemsPicked = 50;
    const loaded = customer.speed;
    expect(loaded).toBeLessThan(before);
    customer.irritation = 1000;
    expect(customer.speed).toBeGreaterThan(loaded);
  });

  it('drops in a crowd', () => {
    const store = new Store({ customersPerMinute: 0, deliveriesPerHour: 0 });
    for (let i = 0; i < 8; i++) store.spawnCustomer();
    store.advance(0.1);
    expect(store.speedAt(store.customers[0].position)).toBeLessThan(0.7);
    expect(store.speedAt({ x: 30, y: 28 })).toBe(1);
  });
});

describe('panic buying', () => {
  const event = StoreEvent.PanicBuying;
  /** Average minutes of the first hour for which there is no toilet roll. */
  const minutesWithout = (config: Partial<SimConfig>, seeds = [1, 2]): number => {
    let minutes = 0;
    for (const seed of seeds) {
      const store = new Store({ opensAt: 12, guardians: 3, seed, ...config });
      for (let i = 0; i < 60; i++) {
        store.advance(60);
        if (store.getStats().toiletRollFill < 0.02) minutes++;
      }
    }
    return minutes / seeds.length;
  };

  it('clears the toilet roll, less so with a limit', () => {
    const panic = minutesWithout({ event });
    expect(minutesWithout({}, [1])).toBe(0);
    expect(panic).toBeGreaterThan(10);
    expect(minutesWithout({ event, purchaseLimit: true })).toBeLessThan(panic);
  });

  it('runs short in the stockroom, however many staff fill shelves', () => {
    const store = new Store({ event, shelfFillers: 6 });
    expect(store.stockroom.has(Category.ToiletRoll)).toBe(true);
    store.stockroom.take(Category.ToiletRoll, Infinity);
    expect(store.stockroom.has(Category.ToiletRoll)).toBe(false);
    expect(store.stockroom.has(Category.Grocery)).toBe(true);
    expect(new Store().stockroom.take(Category.ToiletRoll, 500)).toBe(500);
  });

  it('feeds on empty shelves', () => {
    const { map } = new Store();
    const conditions = conditionsFor({ weather: Weather.Fine, season: Season.Normal, event });
    const packs = (scarcity: number): number => {
      let total = 0;
      for (let id = 1; id <= 300; id++) {
        const options = { id, seed: 1, map, enteredAt: 0, conditions, scarcity };
        const { basket } = new Customer(options);
        total += basket.filter((item) => item.category === Category.ToiletRoll).length;
      }
      return total;
    };
    expect(packs(1)).toBeGreaterThan(packs(0) * 1.5);
  });
});

describe('weather and season', () => {
  it('change nothing on a fine, ordinary day', () => {
    const { profiles, demand, reluctance, wetFloor, panic, rationed, ...rest } = conditionsFor({
      weather: Weather.Fine,
      season: Season.Normal,
    });
    const all = [...Object.values(rest), ...Object.values(profiles), ...Object.values(demand)];
    expect(new Set(all)).toEqual(new Set([1]));
    expect(reluctance).toBe(0);
    expect([wetFloor, panic, rationed]).toEqual([false, false, false]);
  });

  it('combine', () => {
    const both = conditionsFor({ weather: Weather.Snow, season: Season.Christmas });
    const snow = conditionsFor({ weather: Weather.Snow, season: Season.Normal });
    const christmas = conditionsFor({ weather: Weather.Fine, season: Season.Christmas });
    expect(both.arrivals).toBeCloseTo(snow.arrivals * christmas.arrivals);
    expect(both.demand[Category.Bakery]).toBeGreaterThan(1);
  });

  it('make Christmas busier, with more going wrong at the self-checkouts', () => {
    const normal = run({ guardians: 3 });
    const christmas = run({ guardians: 3, season: Season.Christmas });
    expect(christmas.totalCustomers + christmas.traffic.turnedAway).toBeGreaterThan(
      normal.totalCustomers + normal.traffic.turnedAway * 1.1,
    );
    const callsPerCustomer = ({ interventions, lanes }: StoreStats): number =>
      interventions / lanes.self.served;
    expect(callsPerCustomer(christmas)).toBeGreaterThan(callsPerCustomer(normal) * 1.3);
    expect(christmas.avgQueueSeconds).toBeGreaterThan(normal.avgQueueSeconds);
  });

  it('change who uses the self-checkouts', () => {
    const lunchShare = (weather: Weather): number => {
      const store = new Store({ opensAt: 12, weather, changeableWeather: false, guardians: 3 });
      store.advance(3600);
      const self = store.departures.filter((each) => each.servedBy === CheckoutKind.Self);
      const lunch = self.filter((each) => each.profile === CustomerProfile.Lunch);
      return lunch.length / self.length;
    };
    expect(lunchShare(Weather.Hot)).toBeGreaterThan(lunchShare(Weather.Snow) + 0.2);
  });

  it('change during a run, the same way whatever the other settings are', () => {
    const spells = (config: Partial<SimConfig>): string[] => {
      // Opens at midday, so that the store is busy from the start.
      const store = new Store({ opensAt: 12, ...config });
      const seen: string[] = [];
      for (let minute = 0; minute < 120; minute++) {
        store.advance(60);
        seen.push(store.weather.now);
      }
      return seen;
    };
    const usual = spells({ customersPerMinute: 2 });
    expect(new Set(usual).size).toBeGreaterThan(1);
    expect(spells({ customersPerMinute: 1, selfCheckoutRatio: 1 })).toEqual(usual);
    expect(new Set(spells({ customersPerMinute: 1, changeableWeather: false })).size).toBe(1);
  });

  it('are never hot at Christmas, and only snow when it is already cold', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const config = { ...DEFAULT_CONFIG, seed, season: Season.Christmas };
      const kinds = forecast(config).map((each) => each.weather);
      expect(kinds).not.toContain(Weather.Hot);
      kinds.forEach((kind, i) => {
        if (kind === Weather.Snow) expect(kinds[i - 1]).toBe(Weather.Cold);
      });
    }
  });

  it('take effect when they change, and leave the floor wet for a while', () => {
    const store = new Store({ weather: Weather.Rain, customersPerMinute: 1 });
    const raining = store.conditions.deliveries;
    const notices: string[] = [];
    store.events.on('notice', ({ text }) => notices.push(text));
    while (store.weather.now === Weather.Rain) store.advance(1);
    expect(store.conditions.deliveries).toBeLessThan(raining);
    expect(store.carPark.conditions).toBe(store.conditions);
    expect(store.weather.sky).toBeLessThan(0.1);
    const atDoor = LAYOUT.entrance;
    const wet = store.speedAt(atDoor);
    store.advance(300);
    expect(store.weather.ground).toBe(1);
    expect(store.speedAt(atDoor)).toBeGreaterThan(wet);
    expect(notices.length).toBeGreaterThan(0);
  });
});

describe('shelf fillers', () => {
  it('keep a store with no cashiers stocked, and are paid at the shop-floor rate', () => {
    // Over several seeds: how full the shelves are without fillers depends a lot on when people come.
    const seeds = [1, 2, 3];
    const fill = (shelfFillers: number) =>
      seeds.map((seed) => {
        const config = { seed, opensAt: 12, selfCheckoutRatio: 1, guardians: 3, shelfFillers };
        const store = new Store(config);
        store.advance(TRADING.before + 3 * 3600);
        return store.getStats();
      });
    const mean = (runs: StoreStats[], of: (stats: StoreStats) => number): number =>
      runs.reduce((sum, stats) => sum + of(stats), 0) / runs.length;
    const without = fill(0);
    const withTwo = fill(2);
    expect(mean(withTwo, (each) => each.shelfFill)).toBeGreaterThan(
      mean(without, (each) => each.shelfFill) + 0.2,
    );
    expect(mean(withTwo, (each) => each.missedSales)).toBeLessThanOrEqual(
      mean(without, (each) => each.missedSales),
    );
    expect(withTwo[0].wages.shopFloor).toBeGreaterThan(2 * 3 * ECONOMICS.shopFloorPerHour);
    expect(withTwo[0].wages.warehouse).toBeCloseTo(without[0].wages.warehouse);
  });

  it('wait in the stockroom when no shelf needs filling', () => {
    const store = new Store({ customersPerMinute: 0, deliveriesPerHour: 0 });
    store.advance(1800);
    const fillers = store.warehouseWorkers.filter((worker) => worker.onShopFloor);
    expect(fillers).toHaveLength(DEFAULT_CONFIG.shelfFillers);
    for (const filler of fillers) {
      expect(filler.job).toBeNull();
      expect(filler.position.x).toBeGreaterThan(SHOP_WIDTH);
    }
  });
});
