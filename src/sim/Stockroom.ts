import { SHOP_WIDTH, WAREHOUSE } from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { clamp, followPath, randomChoice, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import { PalletLoad, TileType, WarehouseState } from './types';
import type { StaffJob } from './jobs';
import type { Point } from './types';

type Section = keyof typeof WAREHOUSE.capacity;

/** What is in the back, waiting to go out on the shelves. Frozen goods have their own freezer. */
export class Stockroom {
  readonly items: Record<Section, number> = {
    ambient: WAREHOUSE.capacity.ambient * WAREHOUSE.openingFill,
    frozen: WAREHOUSE.capacity.frozen * WAREHOUSE.openingFill,
  };
  /** Cages made up in advance, which saves whoever restocks next some time. */
  readyCages = 0;

  private readonly racks: Record<Section, Tile[]> = { ambient: [], frozen: [] };

  constructor(map: TileMap) {
    map.forEach((tile) => {
      if (tile.type === TileType.StockRack) this.racks.ambient.push(tile);
      if (tile.type === TileType.ColdStore) this.racks.frozen.push(tile);
    });
    this.showOnRacks();
  }

  fill(section: Section): number {
    return this.items[section] / WAREHOUSE.capacity[section];
  }

  hasRoomForPallet(section: Section): boolean {
    return this.items[section] + WAREHOUSE.palletSize <= WAREHOUSE.capacity[section];
  }

  /** Takes up to `wanted` items. Returns how many there were. */
  take(section: Section, wanted: number): number {
    const taken = Math.min(wanted, Math.floor(this.items[section]));
    this.items[section] -= taken;
    this.showOnRacks();
    return taken;
  }

  add(section: Section, items: number): void {
    this.items[section] = Math.min(WAREHOUSE.capacity[section], this.items[section] + items);
    this.showOnRacks();
  }

  /** Racks empty one after another, so that the stockroom looks as full as it is. */
  private showOnRacks(): void {
    for (const section of ['ambient', 'frozen'] as const) {
      const racks = this.racks[section];
      const full = this.fill(section) * racks.length;
      racks.forEach((rack, i) => {
        rack.stock = clamp(full - i, 0, 1);
      });
    }
  }
}

/** A lorry's visit, from setting off to having all its empties back on board. */
export class LorryVisit {
  docked = false;
  /** Full pallets still on board that nobody has come for. */
  toUnload: number = WAREHOUSE.palletsPerLorry;
  returned = 0;

  constructor(readonly due: number) {}

  get isFinished(): boolean {
    return this.returned === WAREHOUSE.palletsPerLorry;
  }

  /** Frozen goods come off first, before they can thaw. */
  nextPallet(): PalletLoad {
    const unloaded = WAREHOUSE.palletsPerLorry - this.toUnload;
    this.toUnload--;
    return unloaded < WAREHOUSE.frozenPallets ? PalletLoad.Frozen : PalletLoad.Full;
  }
}

/** Something on the floor that people slow down for until it is mopped up. */
export interface Spill extends Point {
  id: number;
  claimed: boolean;
}

export interface WarehouseWorld {
  readonly map: TileMap;
  readonly stockroom: Stockroom;
  readonly lorry: LorryVisit | null;
  readonly spills: readonly Spill[];
  spillMopped(spill: Spill): void;
  /** Shopping somebody left behind, to put back or throw away. */
  claimGoBack(): StaffJob | null;
}

const ROUTINE: ReadonlySet<WarehouseState> = new Set([
  WarehouseState.Cleaning,
  WarehouseState.MakingUpCage,
]);

/**
 * Takes full pallets off the lorry with a pump truck, and empty ones back to it. Between lorries they
 * mop up spills, clean the store, and make up cages for whoever restocks next.
 */
export class WarehouseWorker {
  readonly position: Point;
  state = WarehouseState.Idle;
  load = PalletLoad.None;

  private pallet = PalletLoad.Full;
  private spill: Spill | null = null;
  /** A go-back they are clearing up. */
  job: StaffJob | null = null;
  private path: Point[] = [];
  private timer = 0;

  constructor(
    readonly id: number,
    private readonly rng: Rng,
  ) {
    this.position = { ...LAYOUT.backRooms.warehouseStaff[id] };
  }

  /** At work on the spot, rather than on the way there. */
  get isSettled(): boolean {
    return this.path.length === 0;
  }

  update(dt: number, world: WarehouseWorld): void {
    const { map, stockroom, lorry } = world;
    // Lorries and spills do not wait for routine jobs to be finished.
    const lorryWaiting = lorry !== null && lorry.docked && lorry.toUnload > 0;
    const urgent = lorryWaiting || world.spills.some((each) => !each.claimed);
    if (urgent && ROUTINE.has(this.state)) {
      this.state = WarehouseState.Idle;
      this.path = [];
      this.timer = 0;
    }
    if (this.job) {
      if (this.job.update(this.position, dt, map)) {
        this.job = null;
        this.state = WarehouseState.Idle;
      }
      return;
    }
    if (!followPath(this.position, this.path, WAREHOUSE.speed * dt)) return;
    this.timer -= dt;
    if (this.timer > 0) return;

    switch (this.state) {
      case WarehouseState.Idle:
        this.findWork(world, lorryWaiting ? lorry : null);
        break;
      case WarehouseState.Unloading:
        this.load = this.pallet;
        this.goTo(map, WarehouseState.PuttingAway, this.rackSpot(map), WAREHOUSE.putAway);
        break;
      case WarehouseState.PuttingAway: {
        const section = this.load === PalletLoad.Frozen ? 'frozen' : 'ambient';
        // With no room for it, the whole pallet goes back where it came from.
        if (stockroom.hasRoomForPallet(section)) {
          stockroom.add(section, WAREHOUSE.palletSize);
          this.load = PalletLoad.Empties;
        }
        this.goTo(map, WarehouseState.Reloading, this.dock(), WAREHOUSE.lift);
        break;
      }
      case WarehouseState.Reloading:
        this.load = PalletLoad.None;
        if (lorry) lorry.returned++;
        this.state = WarehouseState.Idle;
        break;
      case WarehouseState.Mopping:
        if (this.spill) world.spillMopped(this.spill);
        this.spill = null;
        this.state = WarehouseState.Idle;
        break;
      case WarehouseState.MakingUpCage:
        stockroom.readyCages = Math.min(WAREHOUSE.readyCages, stockroom.readyCages + 1);
        this.state = WarehouseState.Idle;
        break;
      case WarehouseState.Cleaning:
        this.state = WarehouseState.Idle;
        break;
    }
  }

  private findWork(world: WarehouseWorld, lorry: LorryVisit | null): void {
    const { map, stockroom, spills } = world;
    const spill = spills.find((each) => !each.claimed);
    // With a lorry in, only one of the team can be spared for the shop floor.
    const spare = !lorry || this.id === 0;
    const goBack = spare && !spill ? world.claimGoBack() : null;
    if (spill && spare) {
      spill.claimed = true;
      this.spill = spill;
      this.goTo(map, WarehouseState.Mopping, spill, randomRange(this.rng, ...WAREHOUSE.mopping));
    } else if (goBack) {
      this.job = goBack;
      this.state = WarehouseState.ClearingUp;
    } else if (lorry) {
      this.pallet = lorry.nextPallet();
      this.goTo(map, WarehouseState.Unloading, this.dock(), WAREHOUSE.lift);
    } else if (stockroom.readyCages < WAREHOUSE.readyCages && this.rng() < 0.4) {
      const { loading } = LAYOUT.backRooms;
      const beside = { x: loading.x + 1 + this.id, y: loading.y };
      this.goTo(map, WarehouseState.MakingUpCage, beside, WAREHOUSE.makeUpCage);
    } else {
      const seconds = randomRange(this.rng, ...WAREHOUSE.cleaning);
      this.goTo(map, WarehouseState.Cleaning, randomFloor(this.rng, map), seconds);
    }
  }

  private dock(): Point {
    const { dock } = LAYOUT.backRooms;
    return { x: dock.x, y: dock.from + this.id * (dock.to - dock.from) };
  }

  private rackSpot(map: TileMap): Point {
    const { racks, freezer, wallX } = LAYOUT.backRooms;
    const x = randomInt(this.rng, wallX + 3, map.width - 3);
    const row = this.load === PalletLoad.Frozen ? freezer : randomChoice(this.rng, racks);
    return { x, y: row + 2 };
  }

  private goTo(map: TileMap, state: WarehouseState, target: Point, seconds: number): void {
    this.state = state;
    this.path = map.findPath(this.position, target) ?? [];
    this.timer = seconds;
  }
}

/** Somewhere that customers walk, away from the checkouts. */
export function randomFloor(rng: Rng, map: TileMap): Point {
  for (;;) {
    const x = randomInt(rng, 1, SHOP_WIDTH - 2);
    const y = randomInt(rng, 2, LAYOUT.stagingY + 1);
    if (map.isWalkable(x, y)) return { x, y };
  }
}
