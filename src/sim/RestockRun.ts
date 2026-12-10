import { STAFF, STOCK } from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { followPath } from '../utils';
import { sectionFor } from './Stockroom';
import type { Stockroom } from './Stockroom';
import { Carried } from './jobs';
import type { StaffJob } from './jobs';
import type { Category } from './types';
import type { Point } from './types';

enum Phase {
  Fetching,
  Loading,
  Delivering,
  Stocking,
  Returning,
}

/** One trip with a cage of stock: out from the stockroom, along some shelves, and back. */
export class RestockRun implements StaffJob {
  readonly sign = 'Restocking';
  load = 0;
  readonly section: 'ambient' | 'frozen';
  private readonly category: Category | undefined;

  private phase = Phase.Fetching;
  private path: Point[] | null = null;
  private timer: number = STOCK.loadSeconds;

  /** The shelves must already be reserved for this run. */
  constructor(
    private readonly shelves: Tile[],
    private readonly stockroom: Stockroom,
  ) {
    this.category = shelves[0].category;
    this.section = sectionFor(this.category);
  }

  private get loadingSpot(): Point {
    const { loading, frozenLoading } = LAYOUT.backRooms;
    return this.section === 'frozen' ? frozenLoading : loading;
  }

  /** The cage exists from the moment it is loaded until it is put back. */
  get hasCage(): boolean {
    return this.phase !== Phase.Fetching;
  }

  get carried(): Carried | null {
    return this.hasCage ? Carried.Cage : null;
  }

  /** True while the cage is out on the shop floor, in everybody's way. */
  get inTheWay(): boolean {
    return this.phase === Phase.Delivering || this.phase === Phase.Stocking;
  }

  /** The shelf being filled right now. */
  get filling(): Tile | null {
    return this.phase === Phase.Stocking ? this.shelves[0] : null;
  }

  /** Moves the worker and gets on with the job. Returns true once the cage is put back. */
  update(position: Point, dt: number, map: TileMap): boolean {
    this.path ??= map.findPath(position, this.loadingSpot) ?? [];
    if (!followPath(position, this.path, STAFF.speed * dt)) return false;

    switch (this.phase) {
      case Phase.Fetching:
        this.phase = Phase.Loading;
        if (this.section === 'ambient' && this.stockroom.readyCages > 0) {
          this.stockroom.readyCages--;
          this.timer = STOCK.readyCageSeconds;
        }
        break;
      case Phase.Loading:
        this.timer -= dt;
        if (this.timer <= 0) {
          this.load = this.stockroom.take(this.category, STOCK.cageSize);
          this.headToNextShelf(position, map);
        }
        break;
      case Phase.Delivering:
        this.phase = Phase.Stocking;
        break;
      case Phase.Stocking:
        this.fillShelf(position, dt, map);
        break;
      case Phase.Returning:
        this.stockroom.add(this.section, this.load, this.category);
        this.load = 0;
        return true;
    }
    return false;
  }

  private fillShelf(position: Point, dt: number, map: TileMap): void {
    const shelf = this.shelves[0];
    // A fixture that has failed since the run set off is left alone.
    const space = shelf.outOfOrder ? 0 : STOCK.shelfCapacity - shelf.stock;
    const amount = Math.min(STOCK.itemsPerSecond * dt, this.load, space);
    shelf.stock += amount;
    this.load -= amount;
    if (amount < space && this.load > 0) return;
    shelf.reserved = false;
    this.shelves.shift();
    this.headToNextShelf(position, map);
  }

  private headToNextShelf(position: Point, map: TileMap): void {
    const next = this.load > 0 ? this.shelves[0] : undefined;
    if (next) {
      this.phase = Phase.Delivering;
      this.path = map.findPath(position, map.besideShelf(next)[0]) ?? [];
      return;
    }
    // Out of stock or out of shelves. Anything left over goes back on the list.
    for (const shelf of this.shelves) shelf.reserved = false;
    this.phase = Phase.Returning;
    this.path = map.findPath(position, this.loadingSpot) ?? [];
  }
}
