import { describe, expect, it } from 'vitest';
import { MOBILITY, MOOD } from '../../src/data';
import { SelfCheckout } from '../../src/sim/Checkout';
import type { CheckoutWorld } from '../../src/sim/Checkout';
import { Customer, Struggle, mobilityOf } from '../../src/sim/Customer';
import { Store } from '../../src/sim/Store';
import { moodWord } from '../../src/sim/thoughts';
import { CustomerProfile, CustomerState, HelpReason, Mobility } from '../../src/sim/types';
import type { Point, SimEvents } from '../../src/sim/types';
import { TileMap } from '../../src/tileMap';
import { EventEmitter } from '../../src/utils';

const DT = 0.1;
const map = TileMap.createStore(8);

function makeCustomer(id: number, mobility?: Mobility): Customer {
  return new Customer({
    id,
    seed: 7,
    map,
    enteredAt: 0,
    profile: CustomerProfile.Regular,
    mobility,
  });
}

/** Takes a customer through the shop to a self-checkout, until it lets them in, or does not. */
function visitSelfCheckout(customer: Customer, till: Point | null) {
  const checkout = new SelfCheckout(0, map.lanes[0]);
  const gaveUp: Customer[] = [];
  const world: CheckoutWorld = {
    map,
    clock: 0,
    guardianCount: 1,
    gate: null,
    events: new EventEmitter<SimEvents>(),
    reportRow: () => {},
    upsetCashier: () => {},
    tillStaging: () => till,
    reportGaveUp: (who) => gaveUp.push(who),
  };
  for (let clock = 0; clock < 1200; clock += DT) {
    customer.update(DT, {
      map,
      clock,
      chooseCheckout: () => checkout,
      takeStock: (_shelf, wanted) => wanted,
      reportMissing: () => {},
      quickerLane: () => null,
      walkedOut: () => {},
      speedAt: () => 1,
    });
    if (customer.tillsOnly) break;
    checkout.update(DT, world);
    if (checkout.help || customer.itemsScanned > 0) break;
  }
  return { checkout, gaveUp };
}

describe('getting about', () => {
  it('is decided apart from everything else, so nobody else’s shopping changes', () => {
    for (let id = 1; id <= 40; id++) {
      const usual = makeCustomer(id);
      const scooter = makeCustomer(id, Mobility.Scooter);
      expect(scooter.basket).toEqual(usual.basket);
      expect(scooter.patience).toBe(usual.patience);
      expect(usual.mobility).toBe(mobilityOf(7, id));
    }
  });

  it('gives about one shopper in nine a wheelchair, a scooter or a pushchair', () => {
    const ids = Array.from({ length: 4000 }, (_, i) => i + 1);
    const share = ids.filter((id) => mobilityOf(3, id) !== Mobility.OnFoot).length / ids.length;
    const expected = 1 - MOBILITY[Mobility.OnFoot].weight;
    expect(share).toBeGreaterThan(expected * 0.8);
    expect(share).toBeLessThan(expected * 1.2);
    for (const mobility of Object.values(Mobility)) {
      expect(ids.some((id) => mobilityOf(3, id) === mobility)).toBe(true);
    }
  });

  it('slows people down', () => {
    const onFoot = makeCustomer(5, Mobility.OnFoot);
    const wheelchair = makeCustomer(5, Mobility.Wheelchair);
    expect(wheelchair.speed).toBeCloseTo(onFoot.speed * MOBILITY[Mobility.Wheelchair].pace);
  });

  it('never stops somebody on foot at a self-checkout', () => {
    for (let id = 1; id <= 200; id++) {
      expect(makeCustomer(id, Mobility.OnFoot).trySelfCheckout(true)).toBeNull();
    }
  });

  it('sends scooters to a till or to staff, and only to staff when no till is open', () => {
    const outcomes = (canSwitch: boolean): (Struggle | null)[] =>
      Array.from({ length: 300 }, (_, i) =>
        makeCustomer(i + 1, Mobility.Scooter).trySelfCheckout(canSwitch),
      );
    const open = outcomes(true);
    const struggled = open.filter((each) => each !== null).length / open.length;
    expect(struggled).toBeGreaterThan(MOBILITY[Mobility.Scooter].struggles - 0.1);
    expect(open).toContain(Struggle.Till);
    expect(open).toContain(Struggle.Help);
    expect(outcomes(false)).not.toContain(Struggle.Till);
  });

  it('asks only once per visit', () => {
    const customer = makeCustomer(1, Mobility.Scooter);
    customer.trySelfCheckout(true);
    expect(customer.trySelfCheckout(true)).toBeNull();
  });

  it('frees the machine and walks to a till, or locks it until staff come', () => {
    const till = map.lanes[map.lanes.length - 1].queue[0];
    let switched = 0;
    let helped = 0;
    for (let id = 1; id <= 30; id++) {
      const customer = makeCustomer(id, Mobility.Scooter);
      const { checkout, gaveUp } = visitSelfCheckout(customer, till);
      if (customer.tillsOnly) {
        switched++;
        expect(gaveUp).toEqual([customer]);
        expect(checkout.current).toBeNull();
        expect(customer.state).toBe(CustomerState.WalkingToCheckout);
      } else if (checkout.help) {
        helped++;
        expect(checkout.help.reason).toBe(HelpReason.Reach);
        expect(customer.state).toBe(CustomerState.AwaitingHelp);
      }
    }
    expect(switched).toBeGreaterThan(0);
    expect(helped).toBeGreaterThan(0);
  });

  it('shows up in the store’s figures', () => {
    const store = new Store({ opensAt: 12, seed: 4, selfCheckoutRatio: 0.75 });
    store.advance(3600);
    const { access } = store.getStats();
    expect(access.customers).toBeGreaterThan(20);
    expect(access.gaveUp + access.helped).toBeGreaterThan(0);
  });
});

describe('mood', () => {
  it('falls as irritation builds, and hits bottom in a temper', () => {
    const customer = makeCustomer(3);
    const before = customer.mood;
    expect(before).toBeGreaterThanOrEqual(MOOD.start[0]);
    expect(before).toBeLessThanOrEqual(MOOD.start[1]);
    customer.irritation += 30;
    expect(customer.mood).toBeLessThan(before);
    customer.angry = true;
    expect(customer.mood).toBe(0);
    expect(customer.wontReturn).toBe(true);
  });

  it('lifts when staff show them the way', () => {
    const customer = makeCustomer(4);
    // Small enough to leave them above zero whatever their temper.
    customer.irritation += 5;
    const before = customer.mood;
    customer.shownTheWay();
    expect(customer.mood).toBeGreaterThan(before);
  });

  it('puts off anybody wrongly accused of theft, however they feel', () => {
    const customer = makeCustomer(5);
    customer.suspected = true;
    expect(customer.wontReturn).toBe(true);
    customer.wasGuilty = true;
    expect(customer.wontReturn).toBe(false);
  });

  it('has a word for every level', () => {
    expect([90, 50, 30, 10].map(moodWord)).toEqual(['Happy', 'Content', 'Fed up', 'Furious']);
  });

  it('is worse with long queues, and so loses more customers for good', () => {
    const run = (selfCheckoutRatio: number, guardians: number) => {
      const store = new Store({ seed: 11, selfCheckoutRatio, guardians });
      store.advance(3600);
      const stats = store.getStats();
      expect(stats.mood.inStore).not.toBeNull();
      expect(stats.mood.wontReturn).toBeLessThanOrEqual(
        stats.customersServed + stats.customersAbandoned,
      );
      return stats.mood;
    };
    const manned = run(0, 1);
    const selfService = run(1, 1);
    expect(selfService.leaving ?? 100).toBeLessThan(manned.leaving ?? 0);
    expect(selfService.wontReturn).toBeGreaterThan(manned.wontReturn);
  });
});
