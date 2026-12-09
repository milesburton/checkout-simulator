import { ECONOMICS, GO_BACKS, STAFF, STOCK } from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { followPath } from '../utils';
import { Carried } from './jobs';
import type { StaffJob } from './jobs';
import type { Stockroom } from './Stockroom';
import { Category } from './types';
import type { CatalogItem, Point } from './types';

const BINNED: ReadonlySet<Category> = new Set(GO_BACKS.binned);

/** Shopping somebody left on the floor when they walked out. */
export class GoBack {
  /** Set once a member of staff is on the way to it. */
  claimed = false;
  /** Set once it has been picked up off the floor. */
  collected = false;

  constructor(
    readonly id: number,
    readonly position: Point,
    readonly items: readonly CatalogItem[],
    readonly trolley: boolean,
    readonly droppedAt: number,
  ) {}

  /** Items that have to be thrown away, and those that can go back on the shelves. */
  get binned(): CatalogItem[] {
    return this.items.filter((item) => BINNED.has(item.category));
  }

  get returnable(): CatalogItem[] {
    return this.items.filter((item) => !BINNED.has(item.category));
  }
}

/** Told what became of the shopping. */
export interface GoBackReport {
  returned(items: number): void;
  /** `cost` is what the binned food cost the store. */
  binned(items: number, cost: number): void;
}

interface Step {
  to: Point;
  seconds: number;
  /** Shown over the worker while they are at it. */
  sign: string;
  shelf: Tile | null;
  done(): void;
}

/**
 * Clearing up go-backs: picking up each basket or trolley into a cage, putting everything that can
 * be sold back on its shelf in one round of the store, and throwing away the chilled and frozen food
 * in the back.
 */
export class GoBackRun implements StaffJob {
  load = 0;

  private steps: Step[] | null = null;
  private path: Point[] | null = null;
  private timer = 0;
  private picked = 0;

  constructor(
    readonly goBacks: readonly GoBack[],
    private readonly stockroom: Stockroom,
    private readonly report: GoBackReport,
  ) {
    for (const goBack of goBacks) goBack.claimed = true;
  }

  get carried(): Carried | null {
    if (this.picked === 0) return null;
    if (this.goBacks.length > 1) return Carried.Cage;
    return this.goBacks[0].trolley ? Carried.Trolley : Carried.Basket;
  }

  get inTheWay(): boolean {
    return this.carried === Carried.Cage || this.carried === Carried.Trolley;
  }

  get filling(): Tile | null {
    return this.path?.length === 0 ? (this.steps?.[0]?.shelf ?? null) : null;
  }

  get sign(): string {
    return this.steps?.[0]?.sign ?? '';
  }

  update(position: Point, dt: number, map: TileMap): boolean {
    this.steps ??= this.plan(map);
    const step = this.steps[0];
    if (!step) return true;
    this.path ??= map.findPath(position, step.to) ?? [];
    if (!followPath(position, this.path, STAFF.speed * dt)) return false;
    this.timer += dt;
    if (this.timer < step.seconds) return false;
    step.done();
    this.steps.shift();
    this.path = null;
    this.timer = 0;
    return this.steps.length === 0;
  }

  private plan(map: TileMap): Step[] {
    const steps: Step[] = this.goBacks.map((goBack) => ({
      to: goBack.position,
      seconds: GO_BACKS.pickUp,
      sign: 'Go-back',
      shelf: null,
      done: () => {
        goBack.collected = true;
        this.picked++;
        this.load += goBack.items.length;
      },
    }));
    const byCategory = new Map<Category, number>();
    for (const { category } of this.goBacks.flatMap((goBack) => goBack.returnable)) {
      byCategory.set(category, (byCategory.get(category) ?? 0) + 1);
    }
    // Round the store from left to right, as shoppers do.
    const rounds = [...byCategory]
      .map(([category, count]) => {
        const shelves = map.shelves.filter((shelf) => shelf.category === category);
        const shelf = shelves.reduce((best, each) => (each.stock < best.stock ? each : best));
        return { shelf, count };
      })
      .sort((a, b) => a.shelf.x - b.shelf.x);
    for (const { shelf, count } of rounds) {
      steps.push({
        to: map.besideShelf(shelf)[0],
        seconds: count * GO_BACKS.perItem,
        sign: 'Putting back',
        shelf,
        done: () => this.putBack(shelf, count),
      });
    }
    const binned = this.goBacks.flatMap((goBack) => goBack.binned);
    if (binned.length > 0) {
      steps.push({
        to: LAYOUT.backRooms.loading,
        seconds: GO_BACKS.binSeconds,
        sign: 'Binning',
        shelf: null,
        done: () => {
          const cost = binned.reduce(
            (sum, item) => sum + item.price * (1 - ECONOMICS.grossMargin),
            0,
          );
          this.load -= binned.length;
          this.report.binned(binned.length, cost);
        },
      });
    }
    return steps;
  }

  /** What does not fit on the shelf goes to the stockroom on the way back. */
  private putBack(shelf: Tile, count: number): void {
    const space = Math.max(0, Math.floor(STOCK.shelfCapacity - shelf.stock));
    const fits = Math.min(space, count);
    shelf.stock += fits;
    if (count > fits) {
      this.stockroom.add(shelf.category === Category.Frozen ? 'frozen' : 'ambient', count - fits);
    }
    this.load -= count;
    this.report.returned(count);
  }
}
