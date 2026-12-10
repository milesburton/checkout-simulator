import { describe, expect, it } from 'vitest';
import { CARD_OUTAGE, CHECKOUT_FAULT, POWER_CUT } from '../../src/data';
import type { Checkout } from '../../src/sim/Checkout';
import type { Customer } from '../../src/sim/Customer';
import { runStart, tradingSeconds } from '../../src/sim/day';
import { incidentRate, planIncidents } from '../../src/sim/store/incidentPlan';
import { DEFAULT_CONFIG } from '../../src/data';
import { Store } from '../../src/sim/Store';
import { Category, CheckoutKind, CustomerState, Incident, StoreEvent } from '../../src/sim/types';
import type { SimConfig } from '../../src/sim/types';

const SEEDS = [11, 22, 33];

/** Opens at midday, so that the store is busy, with the incident starting at `at`. */
function storeWith(event: StoreEvent, seed: number, changes: Partial<SimConfig> = {}): Store {
  return new Store({
    seed,
    opensAt: 12,
    event,
    incidentAt: 12.25,
    incidentHours: 0.5,
    changeableWeather: false,
    ...changes,
  });
}

/** Runs second by second, calling `check` after each. */
function watch(store: Store, seconds: number, check: (store: Store) => void = () => {}): void {
  for (let i = 0; i < seconds; i++) {
    store.advance(1);
    check(store);
  }
}

/** Seconds from the start of the run until the store's incident starts. */
function untilIncident(store: Store): number {
  return store.config.incidentAt! * 3600 - runStart(store.config);
}

describe('planning incidents', () => {
  it('starts the incident chosen as the event when the settings say', () => {
    const config = { ...DEFAULT_CONFIG, event: StoreEvent.PowerCut, incidentAt: 15 };
    const [spell] = planIncidents(config);
    expect(spell.kind).toBe(Incident.PowerCut);
    expect(spell.from).toBe(15 * 3600 - runStart(config));
    expect(spell.to - spell.from).toBe(config.incidentHours * 3600);
  });

  it('picks a time from the seed when none is set, the same every time', () => {
    const config = { ...DEFAULT_CONFIG, event: StoreEvent.FreezerFailure, incidentAt: null };
    const times = SEEDS.map((seed) => planIncidents({ ...config, seed })[0].from);
    expect(new Set(times).size).toBe(SEEDS.length);
    for (const [index, seed] of SEEDS.entries()) {
      expect(planIncidents({ ...config, seed })[0].from).toBe(times[index]);
      expect(times[index]).toBeGreaterThanOrEqual(config.opensAt * 3600 - runStart(config));
      expect(times[index]).toBeLessThan(tradingSeconds(config));
    }
  });

  it('plans nothing without an incident or random incidents', () => {
    expect(planIncidents({ ...DEFAULT_CONFIG, event: StoreEvent.PanicBuying })).toEqual([]);
    expect(planIncidents(DEFAULT_CONFIG)).toEqual([]);
  });

  it('happens at random on about the share of days asked for, one at a time', () => {
    const config = { ...DEFAULT_CONFIG, incidentChance: 0.3 };
    let days = 0;
    const kinds = new Map<Incident, number>();
    const runs = 2000;
    for (let seed = 1; seed <= runs; seed++) {
      const spells = planIncidents({ ...config, seed });
      if (spells.length > 0) days++;
      for (const { kind } of spells) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      for (let i = 1; i < spells.length; i++) {
        expect(spells[i].from).toBeGreaterThanOrEqual(spells[i - 1].to);
      }
    }
    expect(days / runs).toBeGreaterThan(0.26);
    expect(days / runs).toBeLessThan(0.34);
    expect(kinds.size).toBe(Object.values(Incident).length);
    // Faults are the most common, and cyber attacks the rarest.
    const counts = [...kinds.values()];
    expect(kinds.get(Incident.CheckoutFault)).toBe(Math.max(...counts));
    expect(kinds.get(Incident.CyberAttack)).toBe(Math.min(...counts));
  });

  it('never has an incident at random with no chance of one', () => {
    expect(incidentRate(0, 15)).toBe(0);
    expect(incidentRate(0.5, 0)).toBe(0);
    expect(incidentRate(1, 15)).toBe(incidentRate(0.95, 15));
  });
});

describe('with incidents switched off', () => {
  it('changes nothing, whatever the incident settings say', () => {
    for (const seed of SEEDS.slice(0, 2)) {
      const plain = storeWith(StoreEvent.None, seed);
      const other = storeWith(StoreEvent.None, seed, { incidentAt: null, incidentHours: 6 });
      plain.advance(3600);
      other.advance(3600);
      expect(other.getStats()).toEqual(plain.getStats());
      expect(plain.getStats().incidents.log).toEqual([]);
    }
  });

  it('changes nothing when there is a chance of incidents but none falls in the run', () => {
    const seed = [...Array(200).keys()].find(
      (each) => planIncidents({ ...DEFAULT_CONFIG, seed: each, incidentChance: 0.3 }).length === 0,
    );
    expect(seed).toBeDefined();
    const plain = new Store({ seed });
    const random = new Store({ seed, incidentChance: 0.3 });
    plain.advance(3 * 3600);
    random.advance(3 * 3600);
    expect(random.getStats()).toEqual(plain.getStats());
  });
});

describe('card payments down', () => {
  it('stops the card-only self-checkouts, slows the tills, and sends away anybody without cash', () => {
    for (const seed of SEEDS) {
      const store = storeWith(StoreEvent.CardOutage, seed, { selfCheckoutRatio: 0.5 });
      watch(store, untilIncident(store) + 1);
      expect(store.incident?.kind).toBe(Incident.CardOutage);
      const machines = store.checkouts.filter(({ kind }) => kind === CheckoutKind.Self);
      const dead = machines.filter(({ outOfOrder }) => outOfOrder !== null);
      expect(machines.length - dead.length).toBe(
        Math.round(machines.length * CARD_OUTAGE.cashSelfCheckouts),
      );
      const tills = store.checkouts.filter(({ kind }) => kind === CheckoutKind.Manned);
      expect(tills.every((till) => till.paymentPace === CARD_OUTAGE.tillPayment)).toBe(true);
      // Whoever was already paying finishes, but nobody new uses a card-only machine.
      const finishing = new Map<Checkout, Customer | null>(
        dead.map((each) => [each, each.current]),
      );
      watch(store, 25 * 60, () => {
        for (const machine of dead) {
          if (machine.current && machine.current !== finishing.get(machine)) {
            throw new Error('A card-only self-checkout served somebody new');
          }
        }
      });
      const { incidents, lanes } = store.getStats();
      expect(incidents.walkedOut).toBeGreaterThan(0);
      expect(incidents.salesLost).toBeGreaterThan(0);
      expect(lanes[CheckoutKind.Manned].served).toBeGreaterThan(0);
      watch(store, 10 * 60);
      expect(store.incident).toBeNull();
      expect(
        store.checkouts.every(({ outOfOrder, paymentPace }) => !outOfOrder && paymentPace === 1),
      ).toBe(true);
    }
  });
});

describe('cyber attack', () => {
  it('stops lorries and app orders until systems are back', () => {
    for (const seed of SEEDS) {
      const store = storeWith(StoreEvent.CyberAttack, seed, {
        incidentAt: 12,
        incidentHours: 2,
        lorriesPerHour: 4,
        deliveriesPerHour: 30,
      });
      const from = untilIncident(store);
      const to = from + 2 * 3600;
      let lorriesDuring = 0;
      let wasDocked = false;
      watch(store, to + 1800, (each) => {
        const docked = each.lorry?.docked ?? false;
        if (docked && !wasDocked && each.clock > from + 600 && each.clock < to) lorriesDuring++;
        wasDocked = docked;
        for (const order of each.orders) {
          if (order.placedAt >= from && order.placedAt < to) throw new Error('An order came in');
        }
      });
      const { incidents, lorriesUnloaded } = store.getStats();
      expect(lorriesDuring).toBe(0);
      expect(incidents.lorriesCancelled).toBeGreaterThan(4);
      expect(incidents.ordersRefused).toBeGreaterThan(30);
      expect(incidents.salesLost).toBeGreaterThan(0);
      // Afterwards, lorries come again.
      expect(lorriesUnloaded).toBeGreaterThan(0);
      expect(store.incident).toBeNull();
    }
  });
});

describe('power cut', () => {
  it('clears the floor, shuts the doors, and opens again when the power is back', () => {
    for (const seed of SEEDS) {
      const store = storeWith(StoreEvent.PowerCut, seed);
      watch(store, untilIncident(store) + 2);
      const before = store.getStats();
      expect(store.incident?.kind).toBe(Incident.PowerCut);
      expect(before.incidents.walkedOut).toBeGreaterThan(0);
      expect(before.walkOuts.goBacks).toBeGreaterThan(0);
      watch(store, 29 * 60, (each) => {
        const shopping = each.customers.filter(({ state }) =>
          [CustomerState.Browsing, CustomerState.WalkingToShelf, CustomerState.Queuing].includes(
            state,
          ),
        );
        if (shopping.length > 0) throw new Error('Somebody is still shopping in the dark');
      });
      const during = store.getStats();
      expect(during.totalCustomers).toBe(before.totalCustomers);
      expect(during.incidents.turnedAway).toBeGreaterThan(0);
      expect(during.customersInStore).toBe(0);
      watch(store, 15 * 60);
      expect(store.incident).toBeNull();
      expect(store.getStats().totalCustomers).toBeGreaterThan(during.totalCustomers);
    }
  });

  it('thaws the freezers if it lasts too long', () => {
    const hours = (POWER_CUT.freezersHold + 600) / 3600;
    const store = storeWith(StoreEvent.PowerCut, SEEDS[0], { incidentHours: hours });
    watch(store, untilIncident(store) + POWER_CUT.freezersHold - 5);
    expect(store.getStats().incidents.itemsWrittenOff).toBe(0);
    watch(store, 10);
    expect(store.getStats().incidents.itemsWrittenOff).toBeGreaterThan(0);
  });
});

describe('freezer failure', () => {
  it('writes off the frozen stock and closes the frozen aisle until it is fixed', () => {
    for (const seed of SEEDS) {
      const store = storeWith(StoreEvent.FreezerFailure, seed);
      const frozen = store.map.shelves.filter(({ category }) => category === Category.Frozen);
      const plain = storeWith(StoreEvent.None, seed);
      watch(store, untilIncident(store) - 1);
      const onShelves = frozen.reduce((sum, shelf) => sum + Math.floor(shelf.stock), 0);
      watch(store, 2);
      const { incidents } = store.getStats();
      expect(incidents.itemsWrittenOff).toBe(onShelves);
      expect(incidents.writtenOffCost).toBeGreaterThan(0);
      expect(frozen.every((shelf) => shelf.outOfOrder && shelf.stock === 0)).toBe(true);
      watch(store, 25 * 60, () => {
        if (frozen.some((shelf) => shelf.stock > 0)) throw new Error('A broken freezer was filled');
      });
      frozen[0].stock = 5;
      expect(store.takeStock(frozen[0], 1)).toBe(0);
      frozen[0].stock = 0;
      plain.advance(store.clock);
      const stats = store.getStats();
      expect(stats.missedSales).toBeGreaterThan(plain.getStats().missedSales);
      watch(store, 10 * 60);
      expect(frozen.some((shelf) => shelf.outOfOrder)).toBe(false);
    }
  });
});

describe('self-checkout fault', () => {
  it('takes a few self-checkouts out of use until it is fixed', () => {
    for (const seed of SEEDS) {
      const store = storeWith(StoreEvent.CheckoutFault, seed);
      const machines = (): Checkout[] =>
        store.checkouts.filter(({ kind }) => kind === CheckoutKind.Self);
      watch(store, untilIncident(store) + 2);
      const broken = machines().filter(({ outOfOrder }) => outOfOrder !== null);
      expect(broken.length).toBeGreaterThanOrEqual(CHECKOUT_FAULT.machines[0]);
      expect(broken.length).toBeLessThanOrEqual(CHECKOUT_FAULT.machines[1]);
      expect(store.checkouts.filter(({ outOfOrder }) => outOfOrder !== null)).toEqual(broken);
      const serving = new Map(broken.map((lane) => [lane, lane.current]));
      watch(store, 600, () => {
        for (const lane of broken) {
          if (lane.current) expect(lane.current).toBe(serving.get(lane));
        }
      });
      watch(store, 0.5 * 3600);
      expect(machines().every(({ outOfOrder }) => outOfOrder === null)).toBe(true);
    }
  });
});
