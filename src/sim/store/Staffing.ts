import { ANGER, STAFF, STOCK } from '../../data';
import { createRng, randomRange } from '../../utils';
import type { Rng } from '../../utils';
import { Cashier } from '../Cashier';
import type { Checkout } from '../Checkout';
import { GoBackRun } from '../GoBack';
import { Guardian } from '../Guardian';
import type { StaffJob } from '../jobs';
import { CashierState, CheckoutKind, GuardianState } from '../types';
import type { Point } from '../types';
import type { BackOfHouse } from './BackOfHouse';
import type { StoreContext } from './context';
import type { GoBackPile } from './GoBackPile';
import type { Shelves } from './Shelves';

/**
 * The cashiers and guardians: who is on a till, who goes on a break, and who leaves their post to
 * fill shelves or clear up go-backs, keeping enough lanes and machines covered.
 */
export class Staffing {
  readonly cashiers: Cashier[];
  readonly guardians: Guardian[];

  private readonly temperRng: Rng;

  constructor(
    private readonly store: StoreContext,
    private readonly checkouts: readonly Checkout[],
    private readonly shelves: Shelves,
    private readonly goBacks: GoBackPile,
    private readonly backOfHouse: BackOfHouse,
  ) {
    const { seed, guardians } = store.config;
    const { map } = store;
    this.guardians = Array.from(
      { length: guardians },
      (_, id) => new Guardian(id, createRng(seed + 7919 * (id + 1)), map.posts),
    );
    const manned = checkouts.filter((checkout) => checkout.kind === CheckoutKind.Manned);
    this.cashiers = manned.map((checkout, id) => {
      const seat = map.seats[id % map.seats.length];
      return new Cashier(id, checkout, seat, ((id + 0.5) / manned.length) * STAFF.breakEvery);
    });
    this.temperRng = createRng(seed ^ 0x6b43a9b5);
  }

  /** Once a second: breaks and shelf filling, then the time spent away from posts. */
  manage(): void {
    this.manageCashiers();
    this.countStaffTime();
  }

  /** Guardians at work today: everybody but those taken ill. */
  get guardiansAtWork(): Guardian[] {
    return this.guardians.filter((guardian) => !guardian.isIll);
  }

  /** A go-back to clear or, with no cashiers, shelves to fill, while another guardian stays put. */
  claimGuardianJob(): StaffJob | null {
    const busy = this.guardians.filter((guardian) => guardian.run).length;
    // Somebody stays with the machines, unless there is only one guardian to do everything.
    if (busy > 0 && busy >= this.guardiansAtWork.length - 1) return null;
    return this.goBacks.claim() ?? (this.cashiers.length > 0 ? null : this.shelves.planRestock());
  }

  /** The cashier on this lane walks off to calm down, if somebody else can keep a till open. */
  upsetCashier(checkout: Checkout): void {
    const cashier = this.cashiers.find((each) => each.checkout === checkout);
    const open = this.checkouts.filter((each) => each.accepting).length;
    // Somebody has to stay. If the lane is closing anyway, they get away soon enough.
    if (cashier?.state !== CashierState.OnTill || open < 2) return;
    cashier.walkAway(randomRange(this.temperRng, ...ANGER.coolOff));
    this.staffUpset(`The cashier on lane ${checkout.lane + 1}`);
  }

  canWalkAway(guardian: Guardian): boolean {
    return this.guardians.some(
      (each) => each !== guardian && each.state !== GuardianState.CoolingOff && !each.isIll,
    );
  }

  staffUpset(who: string): void {
    this.store.totals.staffUpset++;
    this.store.notice(`${who} has had enough and needs a few minutes`);
  }

  /** Cashiers and guardians away from their posts filling shelves or clearing up. */
  restockers(): (Cashier | Guardian)[] {
    return [...this.cashiers, ...this.guardians].filter(
      (each) => each.run && (each instanceof Guardian || each.state === CashierState.Restocking),
    );
  }

  /** Whether staff filling shelves or clearing up are close enough to see what goes on here. */
  near(position: Point, within: number): boolean {
    const isNear = (other: Point): boolean =>
      Math.hypot(other.x - position.x, other.y - position.y) < within;
    return (
      this.restockers().some((worker) => isNear(worker.position)) ||
      this.backOfHouse.workers.some((worker) => worker.job && isNear(worker.position))
    );
  }

  /** Decides who leaves their till for a break or to restock, keeping enough lanes open. */
  private manageCashiers(): void {
    // Anybody taken ill is off for the day, and their lane stays closed.
    const count = this.cashiers.filter((each) => !each.isIll).length;
    const onTill = this.cashiers.filter((each) => each.state === CashierState.OnTill);
    // A lone cashier can only leave if there are self-checkouts, which there then always are.
    const minimum = count === 1 ? 0 : Math.ceil(count * STAFF.minimumOpen);
    let spare = onTill.length - minimum;
    if (spare <= 0) return;

    const due = onTill.find((each) => each.isDueBreak(this.store.clock));
    if (due) {
      due.startBreak();
      spare--;
    }
    const quietest = (): Cashier =>
      onTill
        .filter((each) => each !== due)
        .reduce((best, each) =>
          each.checkout.queue.length < best.checkout.queue.length ? each : best,
        );
    // One spare till is kept back, so that go-backs never hold up anybody's break.
    const goBack = spare > 1 && this.goBacks.waitingForCashier() ? this.goBacks.claim() : null;
    if (goBack) {
      quietest().startRestocking(goBack);
      spare--;
    }
    const queuing = onTill.reduce((sum, each) => sum + each.checkout.queue.length, 0);
    const urgent = Math.min(...this.shelves.departmentFill().values()) < STOCK.urgentBelow;
    const busy = queuing > onTill.length * STAFF.longQueue;
    if (spare <= 0 || (busy && !urgent)) return;
    const low = this.shelves.lowShelves().length;
    const restocking = this.cashiers.filter((each) => each.run).length;
    if (restocking >= Math.ceil(low / STOCK.lowShelvesPerPerson)) return;
    const run = this.shelves.planRestock();
    if (run) quietest().startRestocking(run);
  }

  /** Staff time away from tills and machines, which is paid at the shop-floor rate. */
  private countStaffTime(): void {
    const { totals } = this.store;
    for (const worker of this.restockers()) {
      if (worker instanceof Guardian) totals.guardianRestocking++;
      else totals.cashierRestocking++;
      if (worker.run instanceof GoBackRun) totals.goBackSeconds++;
    }
    for (const worker of this.backOfHouse.workers) {
      if (worker.job instanceof GoBackRun) totals.goBackSeconds++;
    }
  }
}
