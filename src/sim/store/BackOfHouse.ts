import { WAREHOUSE } from '../../data';
import type { TileMap } from '../../tileMap';
import { createRng, randomExponential } from '../../utils';
import type { Rng } from '../../utils';
import type { StaffJob } from '../jobs';
import { LorryVisit, WarehouseWorker, randomFloor } from '../Stockroom';
import type { Spill, Stockroom, WarehouseWorld } from '../Stockroom';
import type { StoreContext } from './context';
import type { GoBackPile } from './GoBackPile';
import type { Shelves } from './Shelves';

/** Lorries at the dock, spills on the floor, and the warehouse team and shelf fillers. */
export class BackOfHouse implements WarehouseWorld {
  readonly workers: WarehouseWorker[];
  lorry: LorryVisit | null = null;
  spills: Spill[] = [];
  /** Set while nobody can order stock, so no lorries are sent. */
  held = false;
  /** Lorries that were never sent while that was so. */
  cancelled = 0;
  /** Set during a power cut or cyber attack: staff stop restocking and wait for the incident to end. */
  restockingPaused = false;

  private nextLorry: number;
  private nextSpill: number;

  constructor(
    private readonly store: StoreContext,
    private readonly shelves: Shelves,
    private readonly goBacks: GoBackPile,
    private readonly spillRng: Rng,
  ) {
    const { seed, shelfFillers, lorriesPerHour } = store.config;
    this.workers = Array.from(
      { length: WAREHOUSE.staff + shelfFillers },
      (_, id) =>
        new WarehouseWorker(id, createRng(seed + 15485863 * (id + 1)), id >= WAREHOUSE.staff),
    );
    this.nextSpill = this.spillGap();
    this.nextLorry = lorriesPerHour > 0 ? WAREHOUSE.firstLorry : Infinity;
  }

  get map(): TileMap {
    return this.store.map;
  }

  get stockroom(): Stockroom {
    return this.shelves.stockroom;
  }

  get fillers(): number {
    return this.workers.filter((worker) => worker.onShopFloor).length;
  }

  update(dt: number): void {
    this.manageLorry();
    while (this.store.clock >= this.nextSpill) {
      this.spills.push({
        ...randomFloor(this.spillRng, this.store.map),
        id: ++this.store.totals.spills,
        claimed: false,
      });
      this.nextSpill += this.spillGap();
    }
    for (const worker of this.workers) worker.update(dt, this);
  }

  spillMopped(spill: Spill): void {
    this.spills = this.spills.filter((each) => each !== spill);
    this.store.totals.spillsMopped++;
  }

  claimGoBack(): StaffJob | null {
    return this.goBacks.claim();
  }

  /** The warehouse team fill shelves between lorries, whoever is on the tills. */
  claimShelfRestock(): StaffJob | null {
    if (this.restockingPaused) return null;
    return this.shelves.planRestock();
  }

  /** One lorry at a time: the next only sets off once the dock is clear. */
  private manageLorry(): void {
    const { lorry, store } = this;
    if (!lorry) {
      if (store.clock < this.nextLorry - WAREHOUSE.notice) return;
      const due = store.clock + WAREHOUSE.notice;
      const gap = (3600 / store.config.lorriesPerHour) * store.conditions.lorryGap;
      if (this.held) {
        this.cancelled++;
        this.nextLorry = due + gap;
        return;
      }
      this.lorry = new LorryVisit(due);
      this.nextLorry = due + gap;
      store.carPark.lorry.send();
      return;
    }
    if (!lorry.docked && store.clock >= lorry.due && store.carPark.lorry.isIn) {
      lorry.docked = true;
      this.shelves.lorryArrived();
      store.notice(`Lorry at the stockroom with ${lorry.toUnload} pallets`);
    }
    if (lorry.isFinished) {
      store.totals.lorries++;
      this.lorry = null;
      store.carPark.lorry.leave();
      store.notice('Lorry unloaded, leaving with the empties');
    }
  }

  private spillGap(): number {
    return randomExponential(this.spillRng, 3600 / WAREHOUSE.spillsPerHour);
  }
}
