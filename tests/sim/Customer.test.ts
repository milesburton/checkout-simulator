import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG, ECONOMICS, ERRORS, PROFILES, QUEUE } from '../../src/data';
import { MannedCheckout, SelfCheckout } from '../../src/sim/Checkout';
import type { Checkout } from '../../src/sim/Checkout';
import { Customer } from '../../src/sim/Customer';
import {
  CheckoutKind,
  CustomerProfile,
  CustomerState,
  ScanOutcome,
  WalkOut,
} from '../../src/sim/types';
import type { SimEvents } from '../../src/sim/types';
import { LAYOUT, TileMap } from '../../src/tileMap';
import { EventEmitter } from '../../src/utils';

const DT = 0.1;
const map = TileMap.createStore(8);

function makeCustomer(profile: CustomerProfile, id = 1): Customer {
  return new Customer({ id, seed: 99, map, enteredAt: 0, profile });
}

/** Replaces a customer's dice with a fixed list of rolls. */
function rig(customer: Customer, rolls: number[]): void {
  Object.defineProperty(customer, 'rng', { value: () => rolls.shift() ?? 0.5 });
}

describe('baskets', () => {
  it('has a catalogue of at least 20 items, some of them alcohol', () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(20);
    expect(CATALOG.some((item) => item.ageRestricted)).toBe(true);
    expect(new Set(CATALOG.map((item) => item.id)).size).toBe(CATALOG.length);
  });

  it.each(Object.values(CustomerProfile))('keeps %s baskets within the profile', (profile) => {
    const spec = PROFILES[profile];
    for (let id = 1; id <= 100; id++) {
      const { basket } = makeCustomer(profile, id);
      expect(basket.length).toBeGreaterThanOrEqual(spec.minItems);
      expect(basket.length).toBeLessThanOrEqual(spec.maxItems);
    }
  });

  it('always gives Alcohol customers an age-restricted item, and Lunch customers none', () => {
    for (let id = 1; id <= 50; id++) {
      expect(makeCustomer(CustomerProfile.Alcohol, id).hasAgeRestrictedItems).toBe(true);
      expect(makeCustomer(CustomerProfile.Lunch, id).hasAgeRestrictedItems).toBe(false);
    }
  });
});

describe('state machine', () => {
  let clock: number;
  let checkout: Checkout;
  const events = new EventEmitter<SimEvents>();

  beforeEach(() => {
    clock = 0;
    checkout = new MannedCheckout(0, map.lanes[0]);
  });

  function step(customer: Customer, serve = true): void {
    clock += DT;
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
    if (!serve) return;
    checkout.update(DT, {
      map,
      clock,
      guardianCount: 1,
      gate: null,
      events,
      reportRow: () => {},
      upsetCashier: () => {},
      tillStaging: () => null,
      reportGaveUp: () => {},
    });
  }

  it('walks through every state of a shopping trip in order', () => {
    const customer = makeCustomer(CustomerProfile.Lunch);
    const visited = [customer.state];
    while (customer.state !== CustomerState.Gone && clock < 1200) {
      step(customer);
      if (customer.state !== visited[visited.length - 1]) visited.push(customer.state);
    }
    expect(visited.slice(0, 2)).toEqual([CustomerState.WalkingToShelf, CustomerState.Browsing]);
    expect(visited.slice(-6)).toEqual([
      CustomerState.WalkingToCheckout,
      CustomerState.Queuing,
      CustomerState.Scanning,
      CustomerState.Paying,
      CustomerState.Leaving,
      CustomerState.Gone,
    ]);
    expect(customer.position).toEqual(LAYOUT.exit);

    const total = customer.basket.reduce((sum, item) => sum + item.price, 0);
    const metrics = customer.metrics(clock + 500);
    // Revenue may be below total price if items are on promotion; it should not exceed it.
    expect(metrics.grossRevenue).toBeGreaterThan(0);
    expect(metrics.grossRevenue).toBeLessThanOrEqual(total + 0.01);
    expect(metrics.goodsCost).toBeGreaterThan(0);
    expect(metrics.goodsCost).toBeLessThan(metrics.grossRevenue);
    expect(metrics.laborCost).toBeGreaterThan(0);
    expect(metrics.timeInStore).toBeCloseTo(clock);
    expect(metrics.servedBy).toBe(CheckoutKind.Manned);
  });

  it('gives up after losing patience, unless next in line', () => {
    const first = makeCustomer(CustomerProfile.Lunch, 1);
    const second = makeCustomer(CustomerProfile.Lunch, 2);
    while (first.state !== CustomerState.Queuing) step(first, false);
    while (second.state !== CustomerState.Queuing) step(second, false);

    // Nobody is being served, so the queue never moves.
    const limit = 2 * Math.max(first.patience, second.patience);
    for (let t = 0; t < limit && !second.abandoned; t += DT) {
      step(first, false);
      step(second, false);
    }
    expect(first.state).toBe(CustomerState.Queuing);
    expect(second.abandoned).toBe(true);
    expect(second.queueSeconds).toBeLessThanOrEqual(
      second.patience * QUEUE.moodScale[1] + QUEUE.investedMost,
    );
    expect(checkout.queue).toEqual([first]);
    expect(second.metrics(clock)).toMatchObject({
      grossRevenue: 0,
      servedBy: null,
      walkedOut: WalkOut.Reneged,
    });
  });

  it('waits for an age check at a self-checkout, and only once per visit', () => {
    checkout = new SelfCheckout(15, map.lanes[15]);
    const customer = makeCustomer(CustomerProfile.Alcohol);
    while (customer.state !== CustomerState.Queuing) step(customer);
    rig(customer, []);
    for (let t = 0; t < 60; t += DT) step(customer);
    expect(customer.state).toBe(CustomerState.AwaitingHelp);

    checkout.resolveHelp(30);
    expect(customer.ageVerified).toBe(true);
    expect(customer.guardianCost).toBeCloseTo((30 / 3600) * ECONOMICS.guardianPerHour);

    const after = new Set<CustomerState>();
    for (let t = 0; t < 120; t += DT) {
      step(customer);
      after.add(customer.state);
    }
    expect(after).not.toContain(CustomerState.AwaitingHelp);
    expect(after).toContain(CustomerState.Leaving);
  });
});

describe('scan events', () => {
  const inForgottenBand = ERRORS.misBag + ERRORS.forgottenScan / 2;

  it.each([
    ['a clean scan', [0.9], ScanOutcome.Ok],
    ['a mis-bag', [0], ScanOutcome.MisBag],
    ['a forgotten scan that is noticed', [inForgottenBand, 0], ScanOutcome.ForgottenCaught],
    ['a forgotten scan that is not', [inForgottenBand, 0.99], ScanOutcome.ForgottenMissed],
  ])('produces %s at a self-checkout', (_name, rolls, expected) => {
    const customer = makeCustomer(CustomerProfile.Regular);
    rig(customer, [...rolls]);
    expect(customer.rollScan(CheckoutKind.Self, 1)).toBe(expected);
  });

  it('catches more forgotten scans when more guardians are on shift', () => {
    const roll = ERRORS.detectionBase + ERRORS.detectionPerGuardian;
    const customer = makeCustomer(CustomerProfile.Regular);
    rig(customer, [inForgottenBand, roll, inForgottenBand, roll]);
    expect(customer.rollScan(CheckoutKind.Self, 0)).toBe(ScanOutcome.ForgottenMissed);
    expect(customer.rollScan(CheckoutKind.Self, 3)).toBe(ScanOutcome.ForgottenCaught);
  });

  it('never locks a manned lane', () => {
    const customer = makeCustomer(CustomerProfile.Regular);
    rig(customer, [0, ERRORS.misBag / 2]);
    expect(customer.rollScan(CheckoutKind.Manned, 1)).toBe(ScanOutcome.ForgottenMissed);
    expect(customer.rollScan(CheckoutKind.Manned, 1)).toBe(ScanOutcome.Ok);
  });

  it('books a missed item as shrinkage at cost price, not as revenue', () => {
    const customer = makeCustomer(CustomerProfile.Regular);
    const [first, second] = customer.basket;
    customer.recordItem(ScanOutcome.Ok);
    expect(customer.shrinkage).toBe(false);
    customer.recordItem(ScanOutcome.ForgottenMissed);
    expect(customer.shrinkage).toBe(true);
    expect(customer.bill.revenue).toBe(first.price);
    expect(customer.bill.shrinkageCost).toBeCloseTo(second.cost);
  });
});
