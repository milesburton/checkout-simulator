import { describe, expect, it } from 'vitest';
import { MEDICAL } from '../../src/data';
import { Store } from '../../src/sim/Store';

/** People taken ill over whole days. Apart from medical.test.ts so that the two run side by side. */

/** A short, quiet day, to keep the tests quick. */
const DAY = { opensAt: 9, closesAt: 15, customersPerMinute: 2 };

describe('illness over a day', () => {
  /** Calls in a day, with what is needed to tell one run from another. */
  const day = (seed: number) => {
    const store = new Store({ seed, ...DAY });
    const seen: string[] = [];
    store.events.on('notice', ({ text, clock }) => {
      if (/ambulance|collapsed/i.test(text)) seen.push(`${clock.toFixed(1)} ${text}`);
    });
    while (!store.finished) store.advance(600);
    return { calls: store.getStats().medical.ambulanceCalls, seen };
  };

  it('is the same for the same seed', () => {
    expect(day(7)).toEqual(day(7));
  });

  it('happens about as often as configured', () => {
    const seeds = [11, 12, 13, 14, 15, 16, 17, 18];
    const calls = seeds.reduce((sum, seed) => sum + day(seed).calls, 0);
    const expected = seeds.length * (DAY.closesAt - DAY.opensAt) * MEDICAL.perHour;
    // Nobody is taken ill while an ambulance is already here, so a little under the rate.
    expect(calls).toBeGreaterThan(expected * 0.5);
    expect(calls).toBeLessThan(expected * 1.5);
    // Eight whole days: well inside the usual limit alone, but not under coverage on a busy runner.
  }, 180_000);
});
