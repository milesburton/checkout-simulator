import { TRADING } from '../../data';
import { entranceDoor, lineSpot } from './layout';
import type { Walker } from './types';

/**
 * Before opening, anybody reaching the door joins a line along the shop front. Once the doors open
 * they are let in one at a time, and everybody behind shuffles up.
 */
export class DoorLine {
  /** Set until the doors open. */
  closed = false;
  /** People waiting outside for the doors to open, first in line first. */
  readonly waiting: Walker[] = [];
  /** Most who were waiting at once. */
  longest = 0;

  private letInIn = 0;
  /** Those let in from the line, on their way through the door. */
  private readonly letIn = new WeakSet<Walker>();

  update(walkers: readonly Walker[], dt: number): void {
    const line = this.waiting;
    // Latecomers join the back while the line is still going in.
    if (this.closed || line.length > 0) {
      const joined = new Set(line);
      for (const walker of walkers) {
        const atDoor = walker.inbound && walker.steps.length === 0;
        if (!atDoor || joined.has(walker) || this.letIn.has(walker)) continue;
        walker.steps = [{ to: lineSpot(line.length) }];
        line.push(walker);
      }
      this.longest = Math.max(this.longest, line.length);
    }
    if (this.closed || line.length === 0) return;
    this.letInIn -= dt;
    if (this.letInIn > 0) return;
    this.letInIn = TRADING.letIn;
    const next = line.shift();
    if (next) {
      this.letIn.add(next);
      next.steps = [{ to: entranceDoor() }];
    }
    line.forEach((walker, place) => {
      walker.steps = [{ to: lineSpot(place) }];
    });
  }
}
