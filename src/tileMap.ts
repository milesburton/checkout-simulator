import { MAP_HEIGHT, MAP_WIDTH } from './data';
import { buildStore } from './map/buildStore';
import { CATEGORY_COLOURS, TILE_COLOURS } from './map/colours';
import { DOWN, LEFT, RIGHT } from './map/layout';
import { MinHeap } from './map/MinHeap';
import { TileType } from './sim/types';
import type { Category } from './sim/types';
import type { LaneSpot, Point } from './sim/types';

export { CATEGORY_COLOURS, TILE_COLOURS } from './map/colours';
export { LAYOUT } from './map/layout';

export interface Tile {
  readonly x: number;
  readonly y: number;
  type: TileType;
  /** Path-finding cost of stepping onto this tile. 1 is normal floor. */
  cost: number;
  /** What a shelf tile sells. */
  category?: Category;
  /** Direction a shelf is shopped from. Free-standing produce tables have none. */
  facing?: Point;
  /** Items left on a shelf tile. Fractional while somebody is filling it. */
  stock: number;
  /** Set while somebody is on their way to refill this shelf. */
  reserved: boolean;
  /** Set while a fixture has failed and is taped off: nobody takes from it or fills it. */
  outOfOrder?: boolean;
}

const WALKABLE: ReadonlySet<TileType> = new Set([
  TileType.Floor,
  TileType.Aisle,
  TileType.Entrance,
  TileType.Exit,
  TileType.GuardianPost,
  TileType.ReceiptGate,
  TileType.Seat,
  TileType.DockDoor,
]);

const SIDES: readonly Point[] = [LEFT, RIGHT, DOWN, { x: 0, y: -1 }];

const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

export class TileMap {
  hasFoodToGo = true;
  /** One entry per checkout, manned lanes first. Empty unless built by createStore. */
  lanes: LaneSpot[] = [];
  /** Where guardians wait, the most useful spots first. */
  posts: Point[] = [];

  /** Chairs in the staff restaurant, each with the table it belongs to. */
  seats: { seat: Point; table: Point }[] = [];
  /** Waiting positions at the receipt barrier, nearest first. Empty without one. */
  gateQueue: Point[] = [];
  readonly shelves: Tile[] = [];

  private readonly tiles: Tile[];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.tiles = Array.from({ length: width * height }, (_, i) => ({
      x: i % width,
      y: Math.floor(i / width),
      type: TileType.Floor,
      cost: 1,
      stock: 0,
      reserved: false,
    }));
  }

  /** The supermarket, laid out as map/buildStore describes. */
  static createStore(selfCheckouts: number, foodToGo = true, receiptGate = true): TileMap {
    const map = new TileMap(MAP_WIDTH, MAP_HEIGHT);
    buildStore(map, selfCheckouts, foodToGo, receiptGate);
    return map;
  }

  /** Somewhere to stand next to a person. */
  besidePoint({ x, y }: Point): Point {
    const here = { x: Math.round(x), y: Math.round(y) };
    const sides = SIDES.map((side) => ({ x: here.x + side.x, y: here.y + side.y }));
    return sides.find((each) => this.isWalkable(each.x, each.y)) ?? here;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  at(x: number, y: number): Tile {
    if (!this.inBounds(x, y)) throw new RangeError(`Tile ${x},${y} is outside the map`);
    return this.tiles[y * this.width + x];
  }

  set(x: number, y: number, type: TileType): void {
    this.at(x, y).type = type;
  }

  forEach(visit: (tile: Tile) => void): void {
    this.tiles.forEach(visit);
  }

  isWalkable(x: number, y: number): boolean {
    return this.inBounds(x, y) && WALKABLE.has(this.at(x, y).type);
  }

  count(type: TileType): number {
    return this.tiles.filter((tile) => tile.type === type).length;
  }

  /** Walkable tiles from which a category's shelves can be reached, and the shelf at each. */
  browsingSpots(category: Category): (Point & { shelf: Tile })[] {
    return this.shelves
      .filter((shelf) => shelf.category === category)
      .flatMap((shelf) => this.besideShelf(shelf).map((spot) => ({ ...spot, shelf })));
  }

  /** Walkable tiles from which one shelf can be reached. */
  besideShelf({ x, y, facing }: Tile): Point[] {
    return (facing ? [facing] : SIDES)
      .map((side) => ({ x: x + side.x, y: y + side.y }))
      .filter((spot) => this.isWalkable(spot.x, spot.y));
  }

  /**
   * A* over the grid, with diagonal steps that never cut corners. Returns the waypoints after the
   * start, or null when the goal cannot be reached. Written here rather than pulled from the
   * `pathfinding` package because that has no per-tile cost, which the checkout lanes need.
   */
  findPath(from: Point, to: Point): Point[] | null {
    const start = Math.round(from.y) * this.width + Math.round(from.x);
    const goal = Math.round(to.y) * this.width + Math.round(to.x);
    const startTile = this.tiles[start];
    const goalTile = this.tiles[goal];
    if (!startTile || !goalTile || !this.isWalkable(goalTile.x, goalTile.y)) return null;

    const size = this.tiles.length;
    const costs = new Float64Array(size).fill(Infinity);
    const parents = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const open = new MinHeap();
    costs[start] = 0;
    open.push(start, 0);

    for (let current = open.pop(); current !== undefined; current = open.pop()) {
      if (current === goal) return this.tracePath(parents, goal);
      if (closed[current]) continue;
      closed[current] = 1;
      const { x, y } = this.tiles[current];
      for (const [dx, dy] of DIRECTIONS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.isWalkable(nx, ny)) continue;
        const diagonal = dx !== 0 && dy !== 0;
        if (diagonal && !(this.isWalkable(nx, y) && this.isWalkable(x, ny))) continue;
        const next = ny * this.width + nx;
        const cost = costs[current] + this.tiles[next].cost * (diagonal ? Math.SQRT2 : 1);
        if (cost >= costs[next]) continue;
        costs[next] = cost;
        parents[next] = current;
        // Straight-line distance never overestimates, so the path found is the cheapest.
        open.push(next, cost + Math.hypot(goalTile.x - nx, goalTile.y - ny));
      }
    }
    return null;
  }

  private tracePath(parents: Int32Array, goal: number): Point[] {
    const path: Point[] = [];
    for (let i = goal; parents[i] !== -1; i = parents[i]) {
      path.push({ x: this.tiles[i].x, y: this.tiles[i].y });
    }
    return path.reverse();
  }

  /** One flat-coloured block per tile, for the mini-map. */
  drawOverview(ctx: CanvasRenderingContext2D, scale: number): void {
    for (const tile of this.tiles) {
      ctx.fillStyle = tile.category ? CATEGORY_COLOURS[tile.category] : TILE_COLOURS[tile.type];
      ctx.fillRect(tile.x * scale, tile.y * scale, scale + 0.5, scale + 0.5);
    }
  }
}
