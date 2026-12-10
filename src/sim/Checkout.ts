import { ECONOMICS, TIMING } from '../data';
import type { TileMap } from '../tileMap';
import { randomRange } from '../utils';
import type { EventEmitter } from '../utils';
import { Struggle } from './Customer';
import type { Customer } from './Customer';
import { CheckoutKind, CheckoutPhase, CustomerState, HelpReason, ScanOutcome } from './types';
import type { ReceiptGate } from './ReceiptGate';
import type { LaneSpot, Point, SimEvents } from './types';

/** The parts of the store a checkout can see and act on. */
export interface CheckoutWorld {
  readonly map: TileMap;
  readonly clock: number;
  readonly guardianCount: number;
  /** The barrier that self-checkout customers leave through, if there is one. */
  readonly gate: ReceiptGate | null;
  readonly events: EventEmitter<SimEvents>;
  /** Told when a customer starts a row, and whether it gets to the cashier. */
  reportRow(customer: Customer, checkout: Checkout): void;
  /** Where to head for the best open till, or null if none is open. */
  tillStaging(customer: Customer): Point | null;
  /** Told when somebody leaves a self-checkout they could not use, for a till. */
  reportGaveUp(customer: Customer, checkout: Checkout): void;
  upsetCashier(checkout: Checkout): void;
}

export interface HelpRequest {
  readonly checkout: Checkout;
  readonly reason: HelpReason;
  /** Store clock when the lane locked. */
  readonly raisedAt: number;
  /** How long the fix takes once somebody is there. */
  readonly duration: number;
  /** Set once a guardian is on the way. */
  claimed: boolean;
  /** Whether security has been sent to, and has reached, a suspect. */
  securityClaimed: boolean;
  securityPresent: boolean;
}

const HELP_TIME: Readonly<Record<HelpReason, readonly [number, number]>> = {
  [HelpReason.MisBag]: TIMING.misBagHelp,
  [HelpReason.ForgottenScan]: TIMING.forgottenScanHelp,
  [HelpReason.AgeCheck]: TIMING.ageCheckHelp,
  [HelpReason.Suspicion]: TIMING.suspicionHelp,
  [HelpReason.Reach]: TIMING.reachHelp,
};

const midpoint = ([min, max]: readonly [number, number]): number => (min + max) / 2;

/** A queue feeding one or more lanes. Manned lanes have one each; self-checkouts share one. */
export class QueueLine {
  readonly customers: Customer[] = [];
  readonly lanes: Checkout[] = [];

  constructor(private readonly slots: readonly Point[]) {}

  /** Where the nth person waits. Very long queues bunch up at the last slot. */
  slot(index: number): Point {
    return this.slots[Math.min(Math.max(index, 0), this.slots.length - 1)];
  }

  /** Expected seconds before somebody joining now would start being served. */
  estimateWait(): number {
    return this.estimateWaitAt(this.customers.length);
  }

  /**
   * Expected seconds before whoever is `place` in the queue (0 for the front) is served. Forever if
   * every lane it feeds is out of order.
   */
  estimateWaitAt(place: number): number {
    const lanes = this.lanes.filter((lane) => lane.outOfOrder === null);
    if (lanes.length === 0) return Infinity;
    const queued = this.customers
      .slice(0, place)
      .reduce((sum, customer) => sum + lanes[0].estimateService(customer.itemsLeft), 0);
    const nextFree = Math.min(
      ...lanes.map((lane) => (lane.current ? lane.estimateService(lane.current.itemsLeft) : 0)),
    );
    return nextFree + queued / lanes.length;
  }
}

/** A lane: the queue, the customer being served, and the scan, help and payment phases. */
export abstract class Checkout {
  abstract readonly kind: CheckoutKind;
  protected abstract readonly scanTime: readonly [number, number];
  protected abstract readonly paymentTime: readonly [number, number];

  current: Customer | null = null;
  phase = CheckoutPhase.Idle;
  help: HelpRequest | null = null;
  busySeconds = 0;
  /** False once the lane is closing. People already queuing are still served. */
  accepting = true;
  /** False while nobody is on the till. */
  staffed = true;
  /** Why the lane cannot take anybody new, such as a power cut. Whoever is being served finishes. */
  outOfOrder: string | null = null;
  /** How much longer than usual paying takes, as when only cash is taken. */
  paymentPace = 1;

  private timer = 0;

  constructor(
    readonly lane: number,
    readonly spot: LaneSpot,
    readonly line: QueueLine = new QueueLine(spot.queue),
  ) {
    line.lanes.push(this);
  }

  get queue(): Customer[] {
    return this.line.customers;
  }

  /** Handles one scanned item. Returns a help reason if the lane locks. */
  protected abstract scanItem(customer: Customer, world: CheckoutWorld): HelpReason | null;

  join(customer: Customer): void {
    this.queue.push(customer);
  }

  removeFromQueue(customer: Customer): void {
    const index = this.queue.indexOf(customer);
    if (index >= 0) this.queue.splice(index, 1);
  }

  estimateService(items: number): number {
    return items * midpoint(this.scanTime) + midpoint(this.paymentTime) * this.paymentPace;
  }

  update(dt: number, world: CheckoutWorld): void {
    if (!this.current && this.staffed && this.outOfOrder === null) this.callNext();
    const customer = this.current;
    if (!customer) return;
    this.busySeconds += dt;
    if (this.kind === CheckoutKind.Manned) {
      customer.laborCost += (dt / 3600) * ECONOMICS.cashierPerHour;
    }
    // Still stepping from the queue into the lane.
    if (!customer.hasArrived) return;

    this.timer -= dt;
    if (this.timer > 0) return;

    switch (this.phase) {
      case CheckoutPhase.Scanning: {
        const row = this.kind === CheckoutKind.Manned ? customer.confront() : null;
        if (row) {
          // Nothing gets scanned until it has blown over.
          this.timer = row.seconds;
          world.reportRow(customer, this);
          if (row.upsetsStaff) world.upsetCashier(this);
          break;
        }
        if (this.kind === CheckoutKind.Self && customer.itemsScanned === 0) {
          const staging = world.tillStaging(customer);
          const struggle = customer.trySelfCheckout(staging !== null);
          if (struggle === Struggle.Till && staging) {
            this.current = null;
            this.phase = CheckoutPhase.Idle;
            this.timer = 0;
            customer.goToTill(world.map, staging);
            world.reportGaveUp(customer, this);
            break;
          }
          if (struggle === Struggle.Help) {
            this.requestHelp(customer, HelpReason.Reach, world);
            break;
          }
        }
        const reason = this.scanItem(customer, world);
        if (reason) this.requestHelp(customer, reason, world);
        else this.continueScanning(customer);
        break;
      }
      case CheckoutPhase.Help:
        // The timer only runs out here when no guardian is on shift and a manager steps in.
        if (world.guardianCount === 0) this.resolveHelp();
        break;
      case CheckoutPhase.Paying:
        if (this.kind === CheckoutKind.Self && customer.rollSuspicion()) {
          this.requestHelp(customer, HelpReason.Suspicion, world);
          break;
        }
        if (this.kind === CheckoutKind.Self && world.gate) {
          // The line for the barrier reaches back to here, so they cannot move off yet.
          if (world.gate.isFull) break;
          world.gate.join(customer);
        } else {
          customer.leave(world.map);
        }
        this.current = null;
        this.phase = CheckoutPhase.Idle;
        break;
      case CheckoutPhase.Idle:
        break;
    }
  }

  /** Clears the problem and lets the customer carry on. */
  resolveHelp(guardianSeconds = 0): void {
    const customer = this.current;
    if (!this.help || !customer) return;
    customer.guardianCost += (guardianSeconds / 3600) * ECONOMICS.guardianPerHour;
    const { reason } = this.help;
    if (reason === HelpReason.AgeCheck) customer.ageVerified = true;
    this.help = null;
    // Discard whatever was left of the no-guardian countdown.
    this.timer = 0;
    if (reason === HelpReason.Suspicion) {
      // They had already paid, or now settle up for what was missed.
      customer.settleUp();
      this.phase = CheckoutPhase.Paying;
      customer.state = CustomerState.Paying;
      return;
    }
    this.continueScanning(customer);
  }

  protected addDelay(seconds: number): void {
    this.timer += seconds;
  }

  private callNext(): void {
    const next = this.queue[0];
    if (!next || !next.hasArrived) return;
    this.queue.shift();
    this.current = next;
    next.beginService(this);
    this.phase = CheckoutPhase.Scanning;
    this.timer = randomRange(next.rng, ...this.scanTime) * next.scanPace(this.kind);
  }

  private continueScanning(customer: Customer): void {
    const paying = customer.itemsLeft === 0;
    this.phase = paying ? CheckoutPhase.Paying : CheckoutPhase.Scanning;
    customer.state = paying ? CustomerState.Paying : CustomerState.Scanning;
    // Adding to the timer carries over any age-check delay and the previous tick's overshoot.
    const [min, max] = paying ? this.paymentTime : this.scanTime;
    const pace = paying ? this.paymentPace : customer.scanPace(this.kind);
    this.timer += randomRange(customer.rng, min, max) * pace;
  }

  private requestHelp(customer: Customer, reason: HelpReason, world: CheckoutWorld): void {
    const [min, max] = HELP_TIME[reason];
    const duration = randomRange(customer.rng, min, max);
    this.help = {
      checkout: this,
      reason,
      raisedAt: world.clock,
      duration,
      claimed: false,
      securityClaimed: false,
      securityPresent: false,
    };
    this.phase = CheckoutPhase.Help;
    this.timer = TIMING.noGuardianDelay + duration;
    customer.state = CustomerState.AwaitingHelp;
    world.events.emit('error', { lane: this.lane, reason });
  }
}

export class SelfCheckout extends Checkout {
  readonly kind = CheckoutKind.Self;
  protected readonly scanTime = TIMING.selfScan;
  protected readonly paymentTime = TIMING.selfPayment;

  protected scanItem(customer: Customer, world: CheckoutWorld): HelpReason | null {
    const item = customer.basket[customer.itemsScanned];
    const outcome = customer.rollScan(this.kind, world.guardianCount, world.gate !== null);
    customer.recordItem(outcome);
    if (outcome === ScanOutcome.ForgottenMissed) return null;
    world.events.emit('scan', { lane: this.lane });
    // One visit sorts out everything, so an age check takes priority over a bagging error.
    if (item.ageRestricted && !customer.ageVerified) return HelpReason.AgeCheck;
    if (outcome === ScanOutcome.MisBag) return HelpReason.MisBag;
    if (outcome === ScanOutcome.ForgottenCaught) return HelpReason.ForgottenScan;
    return null;
  }
}

export class MannedCheckout extends Checkout {
  readonly kind = CheckoutKind.Manned;
  protected readonly scanTime = TIMING.mannedScan;
  protected readonly paymentTime = TIMING.mannedPayment;

  protected scanItem(customer: Customer, world: CheckoutWorld): HelpReason | null {
    const item = customer.basket[customer.itemsScanned];
    customer.recordItem(customer.rollScan(this.kind, world.guardianCount));
    world.events.emit('scan', { lane: this.lane });
    if (item.ageRestricted && !customer.ageVerified) {
      // The cashier checks ID on the spot.
      customer.ageVerified = true;
      this.addDelay(TIMING.mannedAgeCheck);
    }
    return null;
  }
}
