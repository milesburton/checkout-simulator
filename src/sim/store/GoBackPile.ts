import { GO_BACKS } from '../../data';
import type { Customer } from '../Customer';
import { GoBack, GoBackRun } from '../GoBack';
import type { Stockroom } from '../Stockroom';
import { CustomerProfile, WalkOut } from '../types';
import type { StoreContext } from './context';

/** Shopping left on the floor by people who walked out, waiting for staff to clear it. */
export class GoBackPile {
  items: GoBack[] = [];

  constructor(
    private readonly store: StoreContext,
    private readonly stockroom: Stockroom,
  ) {}

  /** Whatever somebody who walked out had picked up stays on the floor where they stood. */
  leave(customer: Customer): void {
    this.store.totals.walkedOutValue += customer.picked.reduce((sum, item) => sum + item.price, 0);
    // An incident says for itself why everybody is leaving.
    const quiet = customer.walkedOutWhy === WalkOut.Incident;
    if (this.drop(customer) && customer.profile === CustomerProfile.Bulk && !quiet) {
      this.store.notice('A shopper walked out and left a full trolley behind');
    }
  }

  /** Leaves whatever somebody had picked up on the floor beside them. Returns whether there was any. */
  drop(customer: Customer): boolean {
    if (customer.picked.length === 0) return false;
    const { totals } = this.store;
    this.items.push(
      new GoBack(
        ++totals.goBacks,
        this.store.map.besidePoint(customer.position),
        [...customer.picked],
        customer.profile === CustomerProfile.Bulk,
        this.store.clock,
      ),
    );
    return true;
  }

  /**
   * The oldest go-back that nobody is dealing with yet, and any others close to it that fit in the
   * same cage, as a job for whoever claims them.
   */
  claim(): GoBackRun | null {
    const first = this.items.find((each) => !each.claimed);
    if (!first) return null;
    const distance = ({ position }: GoBack): number =>
      Math.hypot(position.x - first.position.x, position.y - first.position.y);
    const nearby = this.items
      .filter((each) => !each.claimed && each !== first && distance(each) <= GO_BACKS.gatherWithin)
      .sort((a, b) => distance(a) - distance(b));
    const batch = [first];
    let items = first.items.length;
    for (const each of nearby) {
      if (items + each.items.length > GO_BACKS.cageItems) continue;
      batch.push(each);
      items += each.items.length;
    }
    const { store } = this;
    return new GoBackRun(batch, this.stockroom, {
      returned: (count) => {
        store.totals.itemsReturned += count;
      },
      binned: (count, cost) => {
        store.totals.itemsBinned += count;
        store.totals.binnedCost += cost;
      },
    });
  }

  /** One left long enough that a cashier should go and see to it. */
  waitingForCashier(): boolean {
    return this.items.some(
      (each) => !each.claimed && this.store.clock - each.droppedAt >= GO_BACKS.cashierAfter,
    );
  }

  clearCollected(): void {
    this.items = this.items.filter((goBack) => !goBack.collected);
  }
}
