import { createRng, randomExponential } from '../../utils';
import type { Rng } from '../../utils';
import type { Conditions } from '../conditions';
import { profileOf } from '../Customer';
import { footfallAt, lunchAt, runStart } from '../day';
import { CustomerProfile } from '../types';
import type { StoreContext } from './context';

/** When customers are due, and what the weather and time of day were like when they set off. */
export class Arrivals {
  /** Customers planned so far, which is also the id of the latest. */
  planned = 0;

  private next: number;
  private readonly rng: Rng;
  /** What it was like when people set off, which is what they dressed and planned for. */
  private readonly setOffIn = new Map<number, Conditions>();

  constructor(private readonly store: StoreContext) {
    this.rng = createRng(store.config.seed);
    this.next = this.gap(0);
  }

  /** Lets the car park know who is coming, up to `horizon`. */
  plan(horizon: number): void {
    const { config, carPark } = this.store;
    while (this.next <= horizon) {
      const at = this.next;
      const id = ++this.planned;
      const { profiles } = this.store.conditions;
      const lunch = lunchAt(runStart(config) + at);
      const conditions: Conditions = {
        ...this.store.conditions,
        profiles: { ...profiles, [CustomerProfile.Lunch]: profiles[CustomerProfile.Lunch] * lunch },
      };
      this.setOffIn.set(id, conditions);
      carPark.expect({ id, profile: profileOf(config.seed, id, conditions), at }, this.store.clock);
      this.next += this.gap(at);
    }
  }

  /** The conditions customer `id` set off in, which are then forgotten. */
  takeConditions(id: number): Conditions {
    const conditions = this.setOffIn.get(id) ?? this.store.conditions;
    this.setOffIn.delete(id);
    return conditions;
  }

  forget(id: number): void {
    this.setOffIn.delete(id);
  }

  /** Somebody who turned up after closing finds the doors locked and goes home. */
  lockOut(id: number): void {
    this.store.totals.lockedOut++;
    this.sendHome(id);
  }

  /** Somebody at the door goes home without coming in. Returns the conditions they set off in. */
  sendHome(id: number): Conditions {
    const conditions = this.takeConditions(id);
    const profile = profileOf(this.store.config.seed, id, conditions);
    this.store.carPark.left({ id, profile }, { trolley: false, bag: false, items: 0 });
    return conditions;
  }

  /**
   * Seconds from `from` until the next customer arrives. Arrivals follow the footfall through the
   * day: candidates come at the busiest rate, and each is kept with the chance that the time of day
   * allows. Nobody new comes once the doors have shut.
   */
  private gap(from: number): number {
    const { config, conditions } = this.store;
    const busiest = (config.customersPerMinute * conditions.arrivals) / 60;
    if (busiest <= 0) return Infinity;
    const start = runStart(config);
    let at = from;
    for (;;) {
      at += randomExponential(this.rng, 1 / busiest);
      const now = start + at;
      if (now >= config.closesAt * 3600) return Infinity;
      if (this.rng() < footfallAt(now, config)) return at - from;
    }
  }
}
