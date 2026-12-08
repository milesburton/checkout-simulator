import { GATE } from '../data';
import type { TileMap } from '../tileMap';
import { randomRange } from '../utils';
import type { Customer } from './Customer';

/** The barrier at the self-checkout exit. One person at a time scans their receipt to get out. */
export class ReceiptGate {
  readonly queue: Customer[] = [];
  /** Counts down while the person at the front is scanning. */
  private timer: number | null = null;

  constructor(private readonly map: TileMap) {}

  /** When the line reaches back past the machines, nobody else can leave theirs. */
  get isFull(): boolean {
    return this.queue.length >= this.map.gateQueue.length;
  }

  /** True while the barrier is open for somebody. */
  get isScanning(): boolean {
    return this.timer !== null;
  }

  join(customer: Customer): void {
    this.queue.push(customer);
    customer.waitAtGate(this.map, this.map.gateQueue[this.queue.length - 1]);
  }

  update(dt: number): void {
    const customer = this.queue[0];
    if (!customer?.hasArrived) return;
    if (this.timer === null) {
      const { rng } = customer;
      const trouble = rng() < GATE.failure ? randomRange(rng, ...GATE.failureDelay) : 0;
      this.timer = randomRange(rng, ...GATE.scan) + trouble;
    }
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = null;
    this.queue.shift();
    customer.leave(this.map);
    this.queue.forEach((each, i) => each.waitAtGate(this.map, this.map.gateQueue[i]));
  }
}
