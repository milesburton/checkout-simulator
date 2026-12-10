import { STAFF } from '../data';
import type { TileMap } from '../tileMap';
import { followPath } from '../utils';
import type { Checkout } from './Checkout';
import type { StaffJob } from './jobs';
import { CashierState } from './types';
import type { Point } from './types';

/** Works one manned lane, and leaves it closed while restocking or on a break. */
export class Cashier {
  readonly position: Point;
  state = CashierState.OnTill;
  run: StaffJob | null = null;
  /** Off the till because of a row, not for a normal break. */
  upset = false;

  private path: Point[] = [];
  private breakLeft = 0;
  private readonly till: Point;
  private readonly door: Point;

  constructor(
    readonly id: number,
    readonly checkout: Checkout,
    readonly seat: { seat: Point; table: Point },
    private nextBreak: number,
  ) {
    this.till = checkout.spot.till ?? checkout.spot.machine;
    this.door = checkout.spot.staffDoor ?? checkout.spot.assist;
    this.position = { ...this.till };
  }

  /** Taken ill or gone home ill: either way, off for the rest of the day. */
  get isIll(): boolean {
    return this.state === CashierState.Unwell || this.state === CashierState.OffSick;
  }

  /** Taken ill at an empty till or on a break. The lane stays closed for the rest of the day. */
  fallIll(): void {
    this.state = CashierState.Unwell;
    this.path = [];
    this.run = null;
    this.checkout.accepting = false;
    this.checkout.staffed = false;
  }

  isDueBreak(clock: number): boolean {
    return clock >= this.nextBreak;
  }

  startBreak(): void {
    this.nextBreak += STAFF.breakEvery;
    this.breakLeft = STAFF.breakLength;
    this.closeLane();
  }

  /** Finishes the queue, then goes to calm down. */
  walkAway(seconds: number): void {
    this.upset = true;
    this.breakLeft = seconds;
    this.closeLane();
  }

  startRestocking(run: StaffJob): void {
    this.run = run;
    this.closeLane();
  }

  update(dt: number, map: TileMap): void {
    const arrived = followPath(this.position, this.path, STAFF.speed * dt);
    if (!arrived) return;
    switch (this.state) {
      case CashierState.Closing:
        // Everybody already in the queue still gets served.
        if (this.checkout.current || this.checkout.queue.length > 0) break;
        this.checkout.staffed = false;
        this.path = [this.door];
        if (this.run) {
          this.state = CashierState.Restocking;
        } else {
          this.state = CashierState.GoingOnBreak;
          this.path.push(...(map.findPath(this.door, this.seat.seat) ?? []));
        }
        break;
      case CashierState.Restocking:
        if (this.run?.update(this.position, dt, map)) {
          this.run = null;
          this.returnToTill(map);
        }
        break;
      case CashierState.GoingOnBreak:
        this.state = CashierState.OnBreak;
        break;
      case CashierState.OnBreak:
        this.breakLeft -= dt;
        if (this.breakLeft <= 0) this.returnToTill(map);
        break;
      case CashierState.Returning:
        this.state = CashierState.OnTill;
        this.upset = false;
        this.checkout.staffed = true;
        this.checkout.accepting = true;
        break;
      case CashierState.OnTill:
      case CashierState.Unwell:
      case CashierState.OffSick:
        break;
    }
  }

  private closeLane(): void {
    this.state = CashierState.Closing;
    this.checkout.accepting = false;
  }

  private returnToTill(map: TileMap): void {
    this.state = CashierState.Returning;
    this.path = [...(map.findPath(this.position, this.door) ?? []), this.till];
  }
}
