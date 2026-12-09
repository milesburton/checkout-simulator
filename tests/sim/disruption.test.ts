import { describe, expect, it } from 'vitest';
import { LANE_COUNT, STAFF, STOCK } from '../../src/data';
import { Store } from '../../src/sim/Store';
import {
  CashierState,
  Category,
  CheckoutKind,
  CheckoutPhase,
  CustomerState,
  GuardianState,
  GuardianJob,
  HelpReason,
  PoliceState,
  SecurityState,
  ThiefState,
  VehicleKind,
} from '../../src/sim/types';
import type { SimConfig } from '../../src/sim/types';
import { LAYOUT } from '../../src/tileMap';
import type { Tile } from '../../src/tileMap';

/** Runs a store second by second, calling `check` after each. */
function watch(config: Partial<SimConfig>, seconds: number, check: (store: Store) => void): Store {
  // Opens at midday, so that the store is busy from the start.
  const store = new Store({ opensAt: 12, ...config });
  for (let i = 0; i < seconds; i++) {
    store.advance(1);
    check(store);
  }
  return store;
}

describe('stock', () => {
  it('takes from the chosen shelf first, then its department, and never more than there is', () => {
    const store = new Store({ customersPerMinute: 0 });
    const shelves = store.map.shelves.filter((shelf) => shelf.category === Category.Dairy);
    for (const shelf of shelves) shelf.stock = STOCK.shelfCapacity;
    const total = shelves.length * STOCK.shelfCapacity;
    expect(store.takeStock(shelves[0], STOCK.shelfCapacity + 5)).toBe(STOCK.shelfCapacity + 5);
    expect(shelves[0].stock).toBe(0);
    expect(store.takeStock(shelves[0], total)).toBe(total - STOCK.shelfCapacity - 5);
    expect(store.takeStock(shelves[0], 1)).toBe(0);
  });

  it('sends customers away without items that have sold out', () => {
    const store = new Store({ customersPerMinute: 10, deliveriesPerHour: 0 });
    for (const shelf of store.map.shelves) {
      shelf.stock = 0;
      shelf.reserved = true; // nobody refills it
    }
    store.advance(1200);
    const stats = store.getStats();
    expect(stats.missedSales).toBeGreaterThan(0);
    expect(stats.totalRevenue).toBe(0);
    expect(stats.customersServed).toBe(0);
  });

  it('runs down and is topped up again by staff from the tills', () => {
    let restocked = false;
    let lowest = 1;
    let refilled = false;
    const filled = new Set<Tile>();
    watch({ customersPerMinute: 14, selfCheckoutRatio: 0.25 }, 3600, (each) => {
      const { shelfFill, staff } = each.getStats();
      lowest = Math.min(lowest, shelfFill);
      if (staff.restocking > 0) restocked = true;
      for (const cashier of each.cashiers) {
        const shelf = cashier.run?.filling;
        if (shelf) filled.add(shelf);
      }
      if ([...filled].some((shelf) => shelf.stock === STOCK.shelfCapacity)) refilled = true;
      const levels = each.map.shelves.map((shelf) => shelf.stock);
      if (Math.min(...levels) < 0 || Math.max(...levels) > STOCK.shelfCapacity) {
        throw new Error('A shelf holds an impossible amount of stock');
      }
    });
    expect(lowest).toBeLessThan(0.85);
    expect(restocked).toBe(true);
    expect(refilled).toBe(true);
  });

  it('falls to the guardians when there are no cashiers', () => {
    let seen = false;
    watch({ selfCheckoutRatio: 1, guardians: 3 }, 3600, (store) => {
      const busy = store.guardians.filter((each) => each.state === GuardianState.Restocking);
      if (busy.length > 0) seen = true;
      expect(busy.length).toBeLessThan(3);
    });
    expect(seen).toBe(true);
  });

  it('slows shoppers down near a cage', () => {
    let slowed = false;
    watch({ customersPerMinute: 14, selfCheckoutRatio: 0.25 }, 3600, (store) => {
      const worker = store.cashiers.find((each) => each.run?.filling);
      if (worker && store.speedAt(worker.position) < 1) slowed = true;
    });
    expect(slowed).toBe(true);
  });
});

describe('cashiers', () => {
  it('take breaks in the staff restaurant while enough lanes stay open', () => {
    const rested = new Set<number>();
    const store = watch({ selfCheckoutRatio: 0.5 }, STAFF.breakEvery, (each) => {
      const open = each.cashiers.filter((cashier) => cashier.checkout.staffed);
      expect(open.length).toBeGreaterThanOrEqual(each.cashiers.length * STAFF.minimumOpen);
      for (const cashier of each.cashiers) {
        if (cashier.state !== CashierState.OnBreak) continue;
        rested.add(cashier.id);
        expect(cashier.position).toEqual(cashier.seat.seat);
      }
    });
    expect(rested.size).toBeGreaterThanOrEqual(store.cashiers.length - 1);
  });

  it('never leave a customer stranded at a closed lane', () => {
    watch({ customersPerMinute: 14, selfCheckoutRatio: 0.25 }, 3600, (store) => {
      for (const { checkout } of store.cashiers) {
        if (checkout.staffed) continue;
        expect(checkout.current).toBeNull();
        expect(checkout.queue).toHaveLength(0);
      }
    });
  });

  it('can walk from every till to the stockroom and the restaurant', () => {
    const { map } = new Store({ selfCheckoutRatio: 0 });
    for (const { staffDoor } of map.lanes) {
      if (!staffDoor) throw new Error('A manned lane has no way out for its cashier');
      expect(map.findPath(staffDoor, LAYOUT.backRooms.loading)).not.toBeNull();
      for (const { seat } of map.seats) expect(map.findPath(staffDoor, seat)).not.toBeNull();
    }
    expect(map.lanes).toHaveLength(LANE_COUNT);
  });
});

describe('receipt barrier', () => {
  it('lets self-checkout customers out one at a time', () => {
    let longest = 0;
    const store = watch({ selfCheckoutRatio: 0.75, guardians: 3 }, 2400, ({ gate, customers }) => {
      if (!gate) throw new Error('Expected a barrier');
      longest = Math.max(longest, gate.queue.length);
      const waiting = customers.filter((each) => each.state === CustomerState.AtGate);
      expect(waiting).toHaveLength(gate.queue.length);
    });
    expect(longest).toBeGreaterThan(1);
    expect(store.getStats().lanes.self.served).toBeGreaterThan(50);
  });

  it('adds to the time self-checkout customers spend in the store', () => {
    const selfTrip = (receiptGate: boolean): number => {
      // Several runs, because what else happens in any one of them matters more than the barrier.
      const trips = [1, 2, 3, 4, 5, 6].flatMap((seed) => {
        const store = new Store({ receiptGate, guardians: 3, customersPerMinute: 6, seed });
        store.advance(3600);
        return store.departures.filter((each) => each.servedBy === CheckoutKind.Self);
      });
      return trips.reduce((sum, each) => sum + each.timeInStore, 0) / trips.length;
    };
    expect(selfTrip(true)).toBeGreaterThan(selfTrip(false));
  });
});

describe('theft', () => {
  it('accounts for every thief', () => {
    const store = watch({ customersPerMinute: 2 }, 14000, () => {});
    const { security } = store.getStats();
    expect(security.thieves).toBeGreaterThan(10);
    expect(security.caught).toBeGreaterThan(0);
    expect(security.escaped).toBeGreaterThan(0);
    const atLarge = store.thieves.filter((thief) => !thief.caught).length;
    expect(security.caught + security.escaped + atLarge).toBe(security.thieves);
  });

  it('costs more without security guards', () => {
    const stolen = (securityGuards: number): number => {
      const store = new Store({ securityGuards, customersPerMinute: 2 });
      store.advance(14400);
      return store.getStats().security.stolen;
    };
    expect(stolen(0)).toBeGreaterThan(stolen(3));
  });

  it('brings the police, who take every thief that was caught away', () => {
    const steps = new Set<PoliceState>();
    let cars = 0;
    const store = watch({ customersPerMinute: 2, securityGuards: 3 }, 14000, (each) => {
      if (each.police) steps.add(each.police.state);
      if (!each.police?.officers.length) return;
      // Officers are only ever inside while their car is at the kerb.
      const car = each.carPark.vehicles.find(({ kind }) => kind === VehicleKind.Police);
      expect(car?.legs).toHaveLength(0);
      cars++;
    });
    const { security } = store.getStats();
    const { OnTheWay, Entering, Questioning, Leaving } = PoliceState;
    for (const step of [OnTheWay, Entering, Questioning, Leaving]) expect(steps).toContain(step);
    expect(cars).toBeGreaterThan(0);
    expect(security.policeVisits).toBeGreaterThan(0);
    const stillHere = store.thieves.filter((thief) => thief.caught).length;
    expect(security.policeVisits).toBeLessThanOrEqual(security.caught - stillHere);
  });

  it('never needs the police without security to catch anybody', () => {
    const store = watch({ customersPerMinute: 2, securityGuards: 0 }, 7200, () => {});
    expect(store.getStats().security.policeVisits).toBe(0);
    expect(store.police).toBeNull();
  });

  it('keeps a guard with each thief until the police take over', () => {
    let seen = false;
    watch({ customersPerMinute: 2, securityGuards: 3 }, 14000, (store) => {
      for (const guard of store.securityGuards) {
        if (guard.state !== SecurityState.Detaining || !guard.thief) continue;
        seen = true;
        const { Detained, Held, Questioned } = ThiefState;
        expect([Detained, Held, Questioned]).toContain(guard.thief.state);
      }
    });
    expect(seen).toBe(true);
  });
});

describe('guardians', () => {
  it('always have something to do between call-outs', () => {
    const jobs = new Set<GuardianJob>();
    const still = new Map<number, number>();
    watch({ guardians: 4, customersPerMinute: 6 }, 3600, ({ guardians }) => {
      for (const { id, state, job, isSettled } of guardians) {
        if (state === GuardianState.Patrolling) jobs.add(job);
        const idle = state === GuardianState.Patrolling && job === GuardianJob.Walking && isSettled;
        still.set(id, idle ? (still.get(id) ?? 0) + 1 : 0);
        expect(still.get(id)).toBeLessThan(15);
      }
    });
    expect(jobs).toEqual(new Set(Object.values(GuardianJob)));
  });
});

describe('police at a self-checkout', () => {
  it('keep the machine locked, then let the suspect go, and put other shoppers off', () => {
    let questioned = false;
    const config = { selfCheckoutRatio: 1, guardians: 4, customersPerMinute: 10, seed: 3 };
    const store = watch(config, 14000, ({ police, checkouts }) => {
      if (police?.state !== PoliceState.Questioning) return;
      const lane = checkouts.find(
        ({ current }) => current && current.position === police.matter?.position,
      );
      if (!lane) return;
      questioned = true;
      expect(lane.help?.reason).toBe(HelpReason.Suspicion);
    });
    expect(questioned).toBe(true);
    const { security } = store.getStats();
    expect(security.policeAtCheckout).toBeGreaterThan(0);
    expect(security.scaredOff + security.cutShort).toBeGreaterThan(0);
    expect(security.lostToAlarm).toBeGreaterThan(0);
  });
});

describe('suspected theft at a self-checkout', () => {
  it('ties up a guardian and security while other lanes wait for help', () => {
    let bothThere = false;
    let backlog = false;
    const config = { selfCheckoutRatio: 1, guardians: 1, customersPerMinute: 8 };
    const store = watch(config, 14000, ({ checkouts, guardians, securityGuards }) => {
      const suspect = checkouts.find((each) => each.help?.reason === HelpReason.Suspicion);
      if (!suspect?.help?.securityPresent) return;
      if (
        guardians[0].request === suspect.help &&
        securityGuards.some((guard) => guard.state === SecurityState.Attending)
      ) {
        bothThere = true;
      }
      const locked = checkouts.filter((each) => each.phase === CheckoutPhase.Help);
      if (locked.length > 1) backlog = true;
    });
    expect(bothThere).toBe(true);
    expect(backlog).toBe(true);
    const { suspects, wronglySuspected } = store.getStats().security;
    expect(suspects).toBeGreaterThan(0);
    expect(wronglySuspected).toBeLessThanOrEqual(suspects);
  });
});
