import { describe, expect, it } from 'vitest';
import { FUEL, OUTSIDE } from '../../src/data';
import { CAR_PARK, CarPark, NEAR_LANE } from '../../src/sim/CarPark';
import { conditionsFor } from '../../src/sim/conditions';
import { Forecourt } from '../../src/sim/Forecourt';
import { Store } from '../../src/sim/Store';
import { Season, StoreEvent, VehicleKind, Weather } from '../../src/sim/types';

const DT = 0.1;
const crisis = StoreEvent.PetrolCrisis;

/** A petrol station and the road it is on, with nothing else going on. */
function forecourtAlone(options: { crisis?: boolean; limit?: boolean } = {}, seed = 3) {
  const carPark = new CarPark(
    seed,
    conditionsFor({ weather: Weather.Fine, season: Season.Normal }),
  );
  const forecourt = new Forecourt(seed, carPark, options);
  let clock = 0;
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += DT) {
      clock += DT;
      forecourt.update(DT, clock);
      carPark.update(DT, clock);
    }
  };
  return { carPark, forecourt, run };
}

describe('petrol station', () => {
  it('sells fuel at the advertised price, from what is in the tanks', () => {
    const { forecourt, run } = forecourtAlone();
    const before = forecourt.tank;
    run(3600);
    const stats = forecourt.stats();
    expect(stats.served).toBeGreaterThan(20);
    expect(stats.sales).toBeCloseTo(stats.litres * FUEL.pricePerLitre);
    // What is in the tanks has gone down by at least what was sold.
    expect(before - forecourt.tank).toBeGreaterThanOrEqual(stats.litres - 1e-6);
    expect(stats.turnedAway).toBe(0);
    expect(stats.queue).toBeLessThan(5);
  });

  it('never lets a driver over the limit', () => {
    const { forecourt, run } = forecourtAlone({ limit: true });
    run(1800);
    const { served, litres } = forecourt.stats();
    expect(served).toBeGreaterThan(5);
    expect(litres / served).toBeLessThanOrEqual(FUEL.limitPounds / FUEL.pricePerLitre + 1e-9);
  });

  it('turns everybody away when the tanks run dry, until a tanker comes', () => {
    const { forecourt, carPark, run } = forecourtAlone({ crisis: true });
    forecourt.tank = 40;
    run(600);
    expect(forecourt.dry).toBe(true);
    expect(forecourt.stats().turnedAway).toBeGreaterThan(0);
    expect(forecourt.queue).toBe(0);
    expect(forecourt.stats().tankerDue).toBe(true);
    // A tanker comes in the end, and fills the tanks back up.
    run(6000);
    expect(
      carPark.vehicles.some((each) => each.kind === VehicleKind.Tanker) || !forecourt.dry,
    ).toBe(true);
    run(1500);
    expect(forecourt.tank).toBeGreaterThan(FUEL.tankLitres * 0.5);
    expect(forecourt.dry).toBe(false);
  });

  it('keeps drivers queuing in line: nobody waiting for fuel pushes past the car in front', () => {
    const { carPark, forecourt, run } = forecourtAlone({ crisis: true });
    let tooClose = 0;
    for (let minute = 0; minute < 40; minute++) {
      run(60);
      const queuing = carPark.vehicles.filter(
        (each) => each.fuel && Math.abs(each.y - NEAR_LANE) < 0.1,
      );
      for (const a of queuing) {
        for (const b of queuing) {
          if (a !== b && Math.abs(a.x - b.x) < 3) tooClose++;
        }
      }
    }
    expect(forecourt.stats().served).toBeGreaterThan(50);
    expect(tooClose).toBe(0);
  });

  it('keeps its queue off the road, and cones off the way in before it would reach it', () => {
    const { carPark, forecourt, run } = forecourtAlone({ crisis: true });
    let closed = 0;
    for (let second = 0; second < 2400; second++) {
      run(1);
      const waiting = carPark.vehicles.filter((each) => each.fuel && each.stopped);
      // Waiting for fuel only ever happens on the forecourt.
      expect(waiting.every((each) => each.y < CAR_PARK.road.top)).toBe(true);
      expect(forecourt.queue).toBeLessThanOrEqual(FUEL.waitOnSite + 3);
      if (forecourt.closed) closed++;
    }
    const stats = forecourt.stats();
    expect(closed).toBeGreaterThan(60);
    expect(stats.closedOut).toBeGreaterThan(10);
    expect(stats.served).toBeGreaterThan(50);
  });

  it('lets other traffic pass a driver slowing to turn in', () => {
    const { carPark, run } = forecourtAlone({ crisis: true });
    run(1500);
    const passing = carPark.newVehicle(VehicleKind.Car);
    const end = { x: 120, y: NEAR_LANE };
    Object.assign(passing, { x: CAR_PARK.forecourt.entryX - 40, y: NEAR_LANE });
    passing.legs = [{ to: end, speed: OUTSIDE.roadSpeed }];
    carPark.vehicles.push(passing);
    for (let t = 0; t < 60 && passing.legs.length > 0; t += 1) run(1);
    expect(passing.legs).toHaveLength(0);
    expect(passing.held).toBeLessThan(OUTSIDE.overtakeAfter + 5);
  });
});

describe('petrol crisis', () => {
  const average = (config: object, seeds = [1, 2]) => {
    const totals = { queue: 0, served: 0, delay: 0, turnedAway: 0, closedOut: 0 };
    for (const seed of seeds) {
      const store = new Store({ seed, ...config });
      let queue = 0;
      for (let minute = 0; minute < 60; minute++) {
        store.advance(60);
        queue = Math.max(queue, store.getStats().fuel.queue);
      }
      const { fuel, traffic } = store.getStats();
      totals.queue += queue / seeds.length;
      totals.served += fuel.served / seeds.length;
      totals.delay += traffic.avgDelaySeconds / seeds.length;
      totals.turnedAway += traffic.turnedAway / seeds.length;
      totals.closedOut += fuel.closedOut / seeds.length;
    }
    return totals;
  };

  it('brings more drivers than the forecourt can take, who carry on past rather than queue', () => {
    const normal = average({});
    const panic = average({ event: crisis });
    expect(panic.served).toBeGreaterThan(normal.served * 1.5);
    // The queue stops where the forecourt does, and the rest drive on.
    expect(panic.queue).toBeLessThanOrEqual(FUEL.waitOnSite + 3);
    expect(panic.closedOut).toBeGreaterThan(normal.closedOut + 20);
    expect(panic.delay).toBeLessThan(normal.delay + 15);
  });

  it('counts fuel in the profit, and the kiosk in the wages', () => {
    const store = new Store({ seed: 5 });
    store.advance(1800);
    const { fuel, wages } = store.getStats();
    expect(wages.forecourt).toBeGreaterThan(0);
    expect(fuel.profit).toBeCloseTo(fuel.litres * FUEL.marginPerLitre - wages.forecourt);
  });
});
