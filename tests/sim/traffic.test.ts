import { describe, expect, it } from 'vitest';
import { ECONOMICS, TRAFFIC } from '../../src/data';
import { CAR_PARK, MarshalPost, NEAR_LANE } from '../../src/sim/CarPark';
import { Store } from '../../src/sim/Store';
import { VehicleKind } from '../../src/sim/types';
import type { StoreStats } from '../../src/sim/types';

/** More drivers than the car park has spaces for, from midday. */
const OVERSUBSCRIBED = { opensAt: 12, customersPerMinute: 18 };
const SEEDS = [1, 2, 3];
const MINUTES = 90;

interface Run {
  stats: StoreStats;
  /** Most vehicles waiting on the road to turn off it, while no bus was holding everybody up. */
  roadQueue: number;
  /** Most drivers stopped on the road at once to wait for a space. */
  atTurning: number;
  /** Seconds that buses and passing cars were held up by something in front. */
  busHeld: number;
  passersHeld: number;
  /** Visitors the car park lost, and visitors who came in. */
  lost: Set<number>;
  entered: Set<number>;
}

const runs = new Map<string, Run>();

function day(marshals: number, seed: number): Run {
  const key = `${marshals}/${seed}`;
  const kept = runs.get(key);
  if (kept) return kept;
  const store = new Store({ ...OVERSUBSCRIBED, marshals, seed });
  const { carPark } = store;
  const run: Run = {
    stats: store.getStats(),
    roadQueue: 0,
    atTurning: 0,
    busHeld: 0,
    passersHeld: 0,
    lost: new Set(),
    entered: new Set(),
  };
  const takeLost = carPark.takeLost.bind(carPark);
  carPark.takeLost = () => {
    const lost = takeLost();
    for (const id of lost) run.lost.add(id);
    return lost;
  };
  store.events.on('customerEntered', ({ id }) => run.entered.add(id));
  let sinceBus = 0;
  for (let second = 0; second < MINUTES * 60; second++) {
    store.advance(1);
    const { vehicles } = carPark;
    const busStopped = vehicles.some((each) => each.kind === VehicleKind.Bus && each.stopped);
    sinceBus = busStopped ? 0 : sinceBus + 1;
    // A bus at its stop holds up whoever is behind it, as it always has.
    if (sinceBus > 30) {
      run.roadQueue = Math.max(run.roadQueue, carPark.turning.queueOnRoad(carPark.offRoad));
    }
    const onRoad = vehicles.filter((each) => each.y > CAR_PARK.road.top);
    const waiting = onRoad.filter((each) => each.searching !== null && each.stopped);
    run.atTurning = Math.max(run.atTurning, waiting.length);
    for (const each of onRoad) {
      if (each.waited === 0) continue;
      if (each.kind === VehicleKind.Bus) run.busHeld++;
      // Through traffic on the far side of the road.
      else if (each.y > NEAR_LANE + 2 && each.owner === null) run.passersHeld++;
    }
  }
  run.stats = store.getStats();
  runs.set(key, run);
  return run;
}

const mean = (marshals: number, of: (run: Run) => number): number =>
  SEEDS.reduce((sum, seed) => sum + of(day(marshals, seed)), 0) / SEEDS.length;

describe('traffic control on an oversubscribed day', () => {
  it('keeps the queue on the public road short with a marshal at the turning', () => {
    for (const seed of SEEDS) {
      const run = day(1, seed);
      expect(run.roadQueue).toBeLessThanOrEqual(12);
      // Nobody stops on the road to wait for a space.
      expect(run.atTurning).toBe(0);
      expect(run.stats.traffic.longestRoadQueue).toBeLessThan(30);
    }
  });

  it('turns drivers away with the sign, and counts them apart from those who gave up waiting', () => {
    for (const seed of SEEDS) {
      const { stats, lost, entered } = day(1, seed);
      const { drovePast, turnedAway } = stats.traffic;
      expect(drovePast).toBeGreaterThan(5);
      expect(drovePast).toBeGreaterThan(turnedAway);
      // Everybody the car park lost is a customer the store never sees.
      expect(lost.size).toBe(drovePast + turnedAway);
      for (const id of lost) expect(entered.has(id)).toBe(false);
    }
  });

  it('gets drivers parked sooner with marshals, and pays them at the shop-floor rate', () => {
    const toPark = (marshals: number) =>
      mean(marshals, (run) => run.stats.traffic.avgParkingSeconds);
    expect(toPark(1)).toBeLessThan(toPark(0) - 2);
    expect(toPark(2)).toBeLessThan(toPark(0) - 2);
    const delay = (marshals: number) => mean(marshals, (run) => run.stats.traffic.avgDelaySeconds);
    expect(delay(2)).toBeLessThan(delay(0));
    const { stats } = day(2, SEEDS[0]);
    const hours = stats.clockSeconds / 3600;
    expect(stats.wages.marshals).toBeCloseTo(2 * hours * ECONOMICS.shopFloorPerHour);
    expect(day(0, SEEDS[0]).stats.wages.marshals).toBe(0);
  });

  it('still copes without marshals: a few wait at the turning, but never more than one at once', () => {
    for (const seed of SEEDS) {
      const { stats, atTurning, roadQueue } = day(0, seed);
      expect(atTurning).toBeLessThanOrEqual(1);
      expect(roadQueue).toBeLessThan(40);
      expect(stats.traffic.drovePast).toBeGreaterThan(0);
      expect(stats.traffic.turnedAway).toBeLessThan(stats.traffic.drovePast);
      expect(stats.traffic.parked).toBeGreaterThan(400);
    }
  });

  it('keeps the road moving for buses and passing traffic', () => {
    for (const seed of SEEDS) {
      const { busHeld, passersHeld } = day(1, seed);
      expect(busHeld).toBeLessThan(60);
      expect(passersHeld).toBeLessThan(60);
    }
  });
});

describe('the turning', () => {
  it('waves drivers in to wait beside the way in, and lights the sign when there is no room', () => {
    const store = new Store({ ...OVERSUBSCRIBED, marshals: 2, seed: 1 });
    const { turning } = store.carPark;
    let full = 0;
    let waved = 0;
    const posts = new Set<MarshalPost>();
    for (let second = 0; second < 3600; second++) {
      store.advance(1);
      expect(turning.inside.length).toBeLessThanOrEqual(TRAFFIC.waitInside);
      const waiting = turning.inside.filter((each) => each.stopped);
      for (const each of waiting) expect(each.y).toBeLessThan(CAR_PARK.road.top);
      if (store.getStats().traffic.full) full++;
      for (const marshal of turning.marshals.staff) {
        posts.add(marshal.post);
        if (marshal.waving > 0) waved++;
      }
    }
    expect(full).toBeGreaterThan(60);
    expect(waved).toBeGreaterThan(60);
    expect(posts).toEqual(new Set([MarshalPost.Turning, MarshalPost.Lanes]));
  });

  it('changes nothing on a quiet day, when the car park never fills', () => {
    const quiet = { opensAt: 12, customersPerMinute: 6, seed: 4 };
    const without = new Store({ ...quiet, marshals: 0 });
    const with2 = new Store({ ...quiet, marshals: 2 });
    without.advance(3600);
    with2.advance(3600);
    const a = without.getStats();
    const b = with2.getStats();
    expect(a.traffic.drovePast + b.traffic.drovePast).toBe(0);
    expect(a.totalCustomers).toBe(b.totalCustomers);
    expect(b.netProfit).toBeLessThan(a.netProfit);
  });
});
