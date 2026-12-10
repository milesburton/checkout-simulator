import { PANIC, STOCK } from '../../data';
import type { Tile } from '../../tileMap';
import { randomRange } from '../../utils';
import type { Rng } from '../../utils';
import { RestockRun } from '../RestockRun';
import type { Stockroom } from '../Stockroom';
import { Category, StoreEvent } from '../types';
import type { CatalogItem } from '../types';
import type { StoreContext } from './context';

/** The stock on the shop floor: what is on each shelf, what is running low and what has sold out. */
export class Shelves {
  private readonly soldOut = new Set<Tile['category']>();
  private warnedAboutStock = false;

  constructor(
    private readonly store: StoreContext,
    readonly stockroom: Stockroom,
    openingStock: Rng,
  ) {
    for (const shelf of store.map.shelves) {
      shelf.stock = Math.round(STOCK.shelfCapacity * randomRange(openingStock, ...STOCK.opening));
    }
    this.restockRationed();
  }

  /** Takes up to `wanted` from a shelf, then from the rest of its department, nearest first. */
  takeStock(shelf: Tile, wanted: number): number {
    let found = 0;
    const takeFrom = (tile: Tile): void => {
      if (tile.outOfOrder) return;
      const taken = Math.min(wanted - found, Math.floor(tile.stock));
      tile.stock -= taken;
      found += taken;
    };
    takeFrom(shelf);
    if (found < wanted) {
      const distance = (tile: Tile): number =>
        Math.abs(tile.x - shelf.x) + Math.abs(tile.y - shelf.y);
      this.store.map.shelves
        .filter((tile) => tile.category === shelf.category && tile.stock >= 1)
        .sort((a, b) => distance(a) - distance(b))
        .forEach(takeFrom);
    }
    return found;
  }

  /** Where a product is shelved, which depends on whether there is a food-to-go area. */
  shelvedAt(item: CatalogItem): Category {
    return this.store.map.hasFoodToGo ? item.category : (item.elsewhere ?? item.category);
  }

  putBack(items: readonly CatalogItem[]): void {
    for (const item of items) {
      const shelf = this.store.map.shelves.find(
        (each) =>
          each.category === this.shelvedAt(item) &&
          !each.outOfOrder &&
          each.stock <= STOCK.shelfCapacity - 1,
      );
      if (shelf) shelf.stock++;
    }
  }

  /** Share of all shelf space that is stocked. */
  get fill(): number {
    const { shelves } = this.store.map;
    return (
      shelves.reduce((sum, shelf) => sum + shelf.stock, 0) / (shelves.length * STOCK.shelfCapacity)
    );
  }

  get toiletRollFill(): number {
    const shelves = this.store.map.shelves.filter((each) => each.category === Category.ToiletRoll);
    const stock = shelves.reduce((sum, each) => sum + each.stock, 0);
    return stock / (shelves.length * STOCK.shelfCapacity);
  }

  /** Says so when a department sells out, and again only once it has been properly refilled. */
  reportSoldOut(): void {
    const left = new Map<Tile['category'], number>();
    for (const { category, stock } of this.store.map.shelves) {
      left.set(category, (left.get(category) ?? 0) + Math.floor(stock));
    }
    for (const [category, stock] of left) {
      if (stock === 0 && !this.soldOut.has(category)) {
        this.soldOut.add(category);
        this.store.notice(`${category} has sold out`);
      } else if (stock > STOCK.cageSize) {
        this.soldOut.delete(category);
      }
    }
  }

  lowShelves(): Tile[] {
    const threshold = STOCK.shelfCapacity * STOCK.restockBelow;
    return this.store.map.shelves.filter(
      (shelf) => !shelf.reserved && !shelf.outOfOrder && shelf.stock < threshold,
    );
  }

  /** Share of each department's shelf space that is stocked or about to be. */
  departmentFill(): Map<Tile['category'], number> {
    const sums = new Map<Tile['category'], { stock: number; shelves: number }>();
    for (const { category, stock, reserved } of this.store.map.shelves) {
      const sum = sums.get(category) ?? { stock: 0, shelves: 0 };
      sum.stock += reserved ? STOCK.shelfCapacity : stock;
      sum.shelves++;
      sums.set(category, sum);
    }
    return new Map(
      [...sums].map(([category, { stock, shelves }]) => [
        category,
        stock / (shelves * STOCK.shelfCapacity),
      ]),
    );
  }

  /**
   * Reserves the emptiest shelf in the department that is closest to selling out, and whatever
   * nearby could also do with filling up.
   */
  planRestock(): RestockRun | null {
    const wanted = this.lowShelves();
    if (wanted.length === 0) return null;
    const low = wanted.filter(({ category }) => this.stockroom.has(category));
    if (low.length === 0) {
      if (!this.warnedAboutStock)
        this.store.notice('Nothing left in the stockroom to restock with');
      this.warnedAboutStock = true;
      return null;
    }
    const fill = this.departmentFill();
    const urgency = (shelf: Tile): number =>
      (fill.get(shelf.category) ?? 1) + shelf.stock / STOCK.shelfCapacity / 10;
    const first = low.reduce((best, each) => (urgency(each) < urgency(best) ? each : best));
    const distance = (tile: Tile): number =>
      Math.abs(tile.x - first.x) + Math.abs(tile.y - first.y);
    const nearby = this.store.map.shelves
      .filter(
        (shelf) =>
          !shelf.reserved &&
          !shelf.outOfOrder &&
          shelf.category === first.category &&
          shelf.stock < STOCK.shelfCapacity * 0.75 &&
          distance(shelf) < 10,
      )
      .sort((a, b) => distance(a) - distance(b));
    const shelves: Tile[] = [];
    let space = 0;
    for (const shelf of nearby) {
      if (space >= STOCK.cageSize) break;
      shelves.push(shelf);
      space += STOCK.shelfCapacity - shelf.stock;
      shelf.reserved = true;
    }
    return new RestockRun(shelves, this.stockroom);
  }

  /** A lorry has brought more stock, so it is worth saying again if the stockroom runs dry. */
  lorryArrived(): void {
    this.warnedAboutStock = false;
    this.restockRationed();
  }

  /** In panic buying, suppliers send only a little of what everybody is hoarding. */
  private restockRationed(): void {
    if (this.store.config.event !== StoreEvent.PanicBuying) return;
    const { scarce } = this.stockroom;
    for (const [category, items] of Object.entries(PANIC.shortSupply) as [Category, number][]) {
      scarce.set(category, (scarce.get(category) ?? 0) + items);
    }
  }
}
