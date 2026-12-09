import { LANE_COUNT, MAP_HEIGHT, MAP_WIDTH, SHOP_WIDTH, STOCK } from './data';
import { Category, CheckoutKind, TileType } from './sim/types';
import type { LaneSpot, Point } from './sim/types';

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
}

const LEFT: Point = { x: -1, y: 0 };
const RIGHT: Point = { x: 1, y: 0 };
const DOWN: Point = { x: 0, y: 1 };

/** Fixed positions in the store layout, in tile coordinates. */
export const LAYOUT = {
  entrance: { x: 4, y: MAP_HEIGHT - 1 },
  exit: { x: 22, y: MAP_HEIGHT - 1 },
  /** Aisle shelving, with a gap halfway so shoppers can cut through. */
  shelfRows: [4, 5, 6, 7, 8, 10, 11, 12, 13, 14],
  /** Back-to-back shelving units: left edge, then what the left and right faces sell. */
  units: [
    { x: 11, left: Category.Bakery, right: Category.Grocery },
    { x: 15, left: Category.Grocery, right: Category.Grocery },
    { x: 19, left: Category.Grocery, right: Category.Snacks },
    { x: 23, left: Category.Snacks, right: Category.ToiletRoll },
    { x: 27, left: Category.Household, right: Category.Frozen },
    { x: 31, left: Category.Frozen, right: Category.Frozen },
    { x: 35, left: Category.Frozen, right: Category.Alcohol },
    { x: 39, left: Category.Alcohol, right: Category.Chilled },
  ],
  /** Cabinets along the back wall, as inclusive x ranges. */
  backWall: [
    { category: Category.Bakery, from: 10, to: 18 },
    { category: Category.Dairy, from: 20, to: 31 },
    { category: Category.Chilled, from: 33, to: 43 },
  ],
  /** Top-left corners of the 2 by 2 produce tables. */
  produceTables: [3, 6].flatMap((y) => [
    { x: 3, y },
    { x: 6, y },
  ]),
  /** Produce racks on the left wall. */
  produceRows: [3, 4, 5, 6, 7],
  /** Between the door and the self-checkouts: a wall of fridges and an island. */
  foodToGo: { wallFrom: 10, wallTo: 21, islandX: 5, islandFrom: 11, islandTo: 15 },
  /** Counter for delivery orders, just inside the door. Staff stand behind it, by the wall. */
  collection: {
    counter: { x: 2, from: 23, to: 25 },
    staff: [24, 23, 25].map((y) => ({ x: 1, y })),
    /** The first three are at the counter, level with the staff positions. */
    couriers: [
      ...[24, 23, 25].map((y) => ({ x: 3, y })),
      ...[26, 27, 28, 29].map((y) => ({ x: 2, y })),
    ],
  },
  /** By the front wall between the doors, where security keeps thieves until the police come. */
  holding: [17, 14, 11, 8].map((x) => ({ x, y: MAP_HEIGHT - 2 })),
  /** Customers pick a lane once they reach this row. */
  stagingY: 17,
  /** Manned queues grow upwards from just above the checkouts. */
  queueSlots: 5,
  /** Behind the right-hand wall of the shop: stockroom at the back, staff restaurant at the front. */
  backRooms: {
    wallX: SHOP_WIDTH - 1,
    dividerY: 18,
    stockroomDoor: 16,
    restaurantDoor: 27,
    freezer: 2,
    racks: [6, 10],
    /** Where cages are filled, for everyday goods and for frozen ones. */
    loading: { x: SHOP_WIDTH + 1, y: 14 },
    frozenLoading: { x: SHOP_WIDTH + 3, y: 4 },
    /** Opening that lorries back up to. */
    dock: { x: MAP_WIDTH - 1, from: 13, to: 15 },
    warehouseStaff: [
      { x: SHOP_WIDTH + 5, y: 15 },
      { x: SHOP_WIDTH + 7, y: 16 },
    ],
    tables: [22, 25, 29].flatMap((y) => [
      { x: 48, y },
      { x: 52, y },
    ]),
  },
  /** Middle of the three tiles that a manned checkout is long. */
  checkoutY: 24,
  /** First column inside the self-checkout pen. */
  penX: 8,
  /** Left edge of the manned lanes when there are no self-checkouts. */
  firstCheckoutX: 11,
} as const;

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

/** High enough that walking round the whole store beats cutting through a checkout. */
const GATE_COST = 500;

export const TILE_COLOURS: Readonly<Record<TileType, string>> = {
  [TileType.Floor]: '#e4e1d9',
  [TileType.Aisle]: '#d9d6cd',
  [TileType.Shelf]: '#9a6b3f',
  [TileType.SelfCheckout]: '#2f7fd6',
  [TileType.MannedCheckout]: '#2f9e55',
  [TileType.Entrance]: '#7fd0c0',
  [TileType.Exit]: '#f0a58c',
  [TileType.GuardianPost]: '#f5c93b',
  [TileType.Wall]: '#6b7075',
  [TileType.Barrier]: '#8f979d',
  [TileType.Kiosk]: '#b98a56',
  [TileType.ReceiptGate]: '#f5c93b',
  [TileType.StockRack]: '#c47a35',
  [TileType.Table]: '#b98a56',
  [TileType.Seat]: '#6f93b5',
  [TileType.ServingCounter]: '#9aa5ab',
  [TileType.CollectionPoint]: '#12b5ad',
  [TileType.DockDoor]: '#e0b02c',
  [TileType.ColdStore]: '#8fd3ee',
};

export const CATEGORY_COLOURS: Readonly<Record<Category, string>> = {
  [Category.FoodToGo]: '#f08a24',
  [Category.Produce]: '#6cbf4b',
  [Category.Bakery]: '#e0a04a',
  [Category.Dairy]: '#f4f1e4',
  [Category.Chilled]: '#e8836f',
  [Category.Grocery]: '#d9534f',
  [Category.Frozen]: '#8fd3ee',
  [Category.Household]: '#b59be0',
  [Category.ToiletRoll]: '#f3f0f7',
  [Category.Snacks]: '#f6cf45',
  [Category.Alcohol]: '#8e2f4f',
};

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

  /**
   * Builds the supermarket: produce by the door, bakery and fridges round the edge, aisles in the
   * middle. Self-checkouts share a pen near the door and the food-to-go area. Manned lanes fill the
   * rest of the front, up to the right-hand side.
   */
  static createStore(selfCheckouts: number, foodToGo = true, receiptGate = true): TileMap {
    const map = new TileMap(MAP_WIDTH, MAP_HEIGHT);
    map.hasFoodToGo = foodToGo;
    map.buildShell();
    map.buildShelving();
    map.buildBackRooms();
    const mannedX = LAYOUT.firstCheckoutX + selfCheckouts * 2;
    for (let i = 0; i < LANE_COUNT - selfCheckouts; i++) map.buildMannedLane(mannedX + i * 2);

    const { counter } = LAYOUT.collection;
    map.fill(counter.x, counter.from, counter.x, counter.to, TileType.CollectionPoint);

    const y = LAYOUT.checkoutY;
    if (selfCheckouts > 0) map.buildSelfCheckoutPen(selfCheckouts, mannedX - 1, receiptGate);
    else map.fill(LAYOUT.penX - 1, y, mannedX - 1, y, TileType.Barrier);
    const lobby = [12, 20, 28, 36].map((x) => ({ x, y: y + 4 }));
    map.posts.push(...(selfCheckouts > 0 ? lobby.slice(0, 2) : lobby));
    for (const post of map.posts) map.set(post.x, post.y, TileType.GuardianPost);
    return map;
  }

  /** Somewhere to stand next to a person. */
  besidePoint({ x, y }: Point): Point {
    const here = { x: Math.round(x), y: Math.round(y) };
    const sides = SIDES.map((side) => ({ x: here.x + side.x, y: here.y + side.y }));
    return sides.find((each) => this.isWalkable(each.x, each.y)) ?? here;
  }

  private buildShell(): void {
    for (const tile of this.tiles) {
      const { x, y } = tile;
      if (x === 0 || y === 0 || x === this.width - 1 || y === this.height - 1) {
        tile.type = TileType.Wall;
      } else if (y < LAYOUT.stagingY && x >= LAYOUT.units[0].x - 1 && x < SHOP_WIDTH) {
        tile.type = TileType.Aisle;
      }
    }
    // Double doors.
    const { entrance, exit } = LAYOUT;
    this.fill(entrance.x, entrance.y, entrance.x + 1, entrance.y, TileType.Entrance);
    this.fill(exit.x, exit.y, exit.x + 1, exit.y, TileType.Exit);
  }

  private buildShelving(): void {
    for (const unit of LAYOUT.units) {
      for (const y of LAYOUT.shelfRows) {
        this.setShelf(unit.x, y, unit.left, LEFT);
        this.setShelf(unit.x + 1, y, unit.right, RIGHT);
      }
    }
    for (const { category, from, to } of LAYOUT.backWall) {
      for (let x = from; x <= to; x++) this.setShelf(x, 1, category, DOWN);
    }
    for (const y of LAYOUT.shelfRows) {
      this.setShelf(SHOP_WIDTH - 2, y, Category.Chilled, LEFT);
    }
    for (const y of LAYOUT.produceRows) this.setShelf(1, y, Category.Produce, RIGHT);

    // Without a food-to-go area the same fixtures hold more fruit and vegetables.
    const { wallFrom, wallTo, islandX, islandFrom, islandTo } = LAYOUT.foodToGo;
    const lunch = this.hasFoodToGo ? Category.FoodToGo : Category.Produce;
    for (let y = wallFrom; y <= wallTo; y++) this.setShelf(1, y, lunch, RIGHT);
    for (let y = islandFrom; y <= islandTo; y++) {
      this.setShelf(islandX, y, lunch, LEFT);
      this.setShelf(islandX + 1, y, lunch, RIGHT);
    }
    for (const { x, y } of LAYOUT.produceTables) {
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ]) {
        this.setShelf(x + dx, y + dy, Category.Produce);
      }
    }
  }

  private buildBackRooms(): void {
    const { wallX, dividerY, stockroomDoor, restaurantDoor, racks, tables, dock } =
      LAYOUT.backRooms;
    this.fill(dock.x, dock.from, dock.x, dock.to, TileType.DockDoor);
    this.fill(wallX, 1, wallX, this.height - 2, TileType.Wall);
    this.fill(wallX, dividerY, this.width - 2, dividerY, TileType.Wall);
    for (const y of [stockroomDoor, restaurantDoor]) this.set(wallX, y, TileType.Floor);
    const { freezer } = LAYOUT.backRooms;
    this.fill(wallX + 3, freezer, this.width - 3, freezer + 1, TileType.ColdStore);
    for (const y of racks) this.fill(wallX + 3, y, this.width - 3, y + 1, TileType.StockRack);
    this.fill(wallX + 3, dividerY + 1, this.width - 3, dividerY + 1, TileType.ServingCounter);
    for (const table of tables) {
      this.set(table.x, table.y, TileType.Table);
      for (const side of [-1, 1]) {
        const seat = { x: table.x + side, y: table.y };
        this.set(seat.x, seat.y, TileType.Seat);
        this.seats.push({ seat, table });
      }
    }
  }

  private buildMannedLane(x: number): void {
    const y = LAYOUT.checkoutY;
    const machine = { x, y };
    const stand = { x: machine.x + 1, y };
    this.fill(machine.x, y - 1, machine.x, y + 1, TileType.MannedCheckout);
    this.at(stand.x, y - 1).cost = GATE_COST;
    this.lanes.push({
      kind: CheckoutKind.Manned,
      machine,
      stand,
      assist: { x: stand.x, y: y + 1 },
      approach: [stand],
      till: { x: machine.x - 0.33, y: y + 0.08 },
      staffDoor: { x: machine.x - 1, y: y + 1 },
      queue: Array.from({ length: LAYOUT.queueSlots }, (_, i) => ({ x: stand.x, y: y - 2 - i })),
    });
  }

  /**
   * Two facing rows of machines with a corridor between them. People enter at the top left from a
   * single snaking queue and leave at the right.
   */
  private buildSelfCheckoutPen(count: number, railEnd: number, receiptGate: boolean): void {
    const left = LAYOUT.penX;
    const y = LAYOUT.checkoutY;
    const columns = Math.ceil(count / 2);
    const right = left + columns * 2;
    this.fill(left - 1, y - 2, railEnd, y - 2, TileType.Barrier);
    this.fill(left - 1, y + 2, right, y + 2, TileType.Barrier);
    this.fill(left - 1, y - 2, left - 1, y + 2, TileType.Barrier);
    const gate = { x: left, y: y - 2 };
    this.set(gate.x, gate.y, TileType.Floor);
    this.at(gate.x, gate.y).cost = GATE_COST;

    // Space saved by the compact pen goes to a customer service desk.
    if (railEnd - right >= 8) {
      this.fill(right + 4, y - 2, Math.min(right + 12, railEnd - 1), y - 1, TileType.Kiosk);
    }

    const queue = snakeQueue({ x: left, y: y - 3 }, Math.min(8, Math.max(3, columns * 2)), 4);
    const spots = Array.from({ length: count }, (_, i) => {
      const x = left + 1 + (i % columns) * 2;
      const side = i < columns ? -1 : 1;
      return { machine: { x, y: y + side * 2 }, stand: { x, y: y + side }, assist: { x, y } };
    });
    for (const { machine, stand } of spots) {
      this.set(machine.x, machine.y, TileType.SelfCheckout);
      // Walk down the middle of the corridor rather than through people using the machines.
      this.at(stand.x, stand.y).cost = 3;
    }
    if (receiptGate) {
      this.fill(right + 1, y - 1, right + 1, y + 1, TileType.Barrier);
      this.set(right + 1, y, TileType.ReceiptGate);
      this.set(right + 1, y + 2, TileType.Barrier);
      this.gateQueue = Array.from({ length: columns * 2 }, (_, i) => ({ x: right - i, y }));
    }
    for (const spot of spots) {
      const inside = this.findPath(gate, spot.stand) ?? [];
      this.lanes.push({
        ...spot,
        kind: CheckoutKind.Self,
        approach: [gate, ...inside],
        queue,
      });
    }
    this.posts.push(
      { x: receiptGate ? right : right + 1, y: receiptGate ? y - 1 : y },
      { x: left, y: y + 1 },
    );
  }

  private fill(x0: number, y0: number, x1: number, y1: number, type: TileType): void {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) this.set(x, y, type);
    }
  }

  private setShelf(x: number, y: number, category: Category, facing?: Point): void {
    const tile = this.at(x, y);
    Object.assign(tile, { type: TileType.Shelf, category, facing, stock: STOCK.shelfCapacity });
    this.shelves.push(tile);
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

/** Binary heap of tile indices ordered by priority. */
class MinHeap {
  private readonly items: { value: number; priority: number }[] = [];

  push(value: number, priority: number): void {
    const items = this.items;
    let i = items.length;
    items.push({ value, priority });
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].priority <= items[i].priority) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop(): number | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (!top || !last) return undefined;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left].priority < items[smallest].priority) smallest = left;
        if (right < items.length && items[right].priority < items[smallest].priority) {
          smallest = right;
        }
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top.value;
  }
}

/** Waiting positions that run right, then back left one row further up, and so on. */
function snakeQueue(start: Point, width: number, rows: number): Point[] {
  return Array.from({ length: width * rows }, (_, i) => {
    const row = Math.floor(i / width);
    const along = i % width;
    return { x: start.x + (row % 2 === 0 ? along : width - 1 - along), y: start.y - row };
  });
}
