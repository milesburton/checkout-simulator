import { DISRUPTION, PACE } from '../../data';
import { LAYOUT } from '../../tileMap';
import type { Checkout } from '../Checkout';
import type { Customer } from '../Customer';
import { CustomerState, HelpReason } from '../types';
import type { Point } from '../types';

const IN_THE_AISLES: ReadonlySet<CustomerState> = new Set([
  CustomerState.WalkingToShelf,
  CustomerState.Browsing,
  CustomerState.WalkingToCheckout,
  CustomerState.Leaving,
]);

/** Everything that can get in people's way on the shop floor, at one moment. */
export interface FloorScene {
  readonly customers: readonly Customer[];
  readonly checkouts: readonly Checkout[];
  /** Cages out on the shop floor. */
  readonly cages: readonly Point[];
  /** Thieves running or held, and police leading somebody out. */
  readonly incidents: readonly Point[];
  readonly spills: readonly Point[];
  readonly goBacks: readonly Point[];
  readonly wetFloor: boolean;
}

interface Obstruction extends Point {
  radius: number;
  speed: number;
}

/** How fast people can get about: slowed by crowds, cages, spills and incidents. */
export class Crowding {
  /** People in the aisles, by tile index. */
  private readonly crowd = new Map<number, number>();
  private obstructions: Obstruction[] = [];

  constructor(private readonly width: number) {}

  /** Takes stock of who and what is where, once a tick. */
  survey(scene: FloorScene): void {
    this.crowd.clear();
    for (const { state, position } of scene.customers) {
      // Queues are orderly, so only people moving about and browsing get in the way.
      if (!IN_THE_AISLES.has(state)) continue;
      const tile = Math.round(position.y) * this.width + Math.round(position.x);
      this.crowd.set(tile, (this.crowd.get(tile) ?? 0) + 1);
    }
    const at = (spots: readonly Point[], kind: { radius: number; speed: number }): Obstruction[] =>
      spots.map(({ x, y }) => ({ x, y, ...kind }));
    this.obstructions = [
      ...at(scene.cages, DISRUPTION.restocking),
      ...at(scene.incidents, DISRUPTION.incident),
      ...at(scene.spills, DISRUPTION.spill),
      ...at(scene.goBacks, DISRUPTION.goBack),
      ...(scene.wetFloor ? at([LAYOUT.entrance], DISRUPTION.wetFloor) : []),
      ...at(
        scene.customers.filter((customer) => customer.rowing > 0).map((each) => each.position),
        DISRUPTION.incident,
      ),
      ...at(
        scene.checkouts
          .filter(({ help }) => help?.reason === HelpReason.Suspicion && help.securityPresent)
          .map(({ spot }) => spot.stand),
        DISRUPTION.incident,
      ),
    ];
  }

  speedAt({ x, y }: Point): number {
    let speed = 1;
    for (const each of this.obstructions) {
      if (Math.hypot(each.x - x, each.y - y) < each.radius) speed = Math.min(speed, each.speed);
    }
    return speed * this.crowdingAt(x, y);
  }

  /** People have to squeeze past each other where it is busy. */
  private crowdingAt(x: number, y: number): number {
    const column = Math.round(x);
    const row = Math.round(y);
    let others = -1;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        others += this.crowd.get((row + dy) * this.width + column + dx) ?? 0;
      }
    }
    return Math.max(PACE.slowest, 1 - Math.max(0, others - PACE.crowd) * PACE.perPerson);
  }
}
