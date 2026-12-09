import { LANE_COUNT, SHOP_WIDTH, STOCK } from '../data';
import { Category, CheckoutKind, TileType } from '../sim/types';
import type { Point } from '../sim/types';
import type { TileMap } from '../tileMap';
import { DOWN, LAYOUT, LEFT, RIGHT } from './layout';

/** High enough that walking round the whole store beats cutting through a checkout. */
const GATE_COST = 500;

/**
 * Builds the supermarket: produce by the door, bakery and fridges round the edge, aisles in the
 * middle. Self-checkouts share a pen near the door and the food-to-go area. Manned lanes fill the
 * rest of the front, up to the right-hand side.
 */
export function buildStore(
  map: TileMap,
  selfCheckouts: number,
  foodToGo: boolean,
  receiptGate: boolean,
): void {
  map.hasFoodToGo = foodToGo;
  buildShell(map);
  buildShelving(map);
  buildBackRooms(map);
  const mannedX = LAYOUT.firstCheckoutX + selfCheckouts * 2;
  for (let i = 0; i < LANE_COUNT - selfCheckouts; i++) buildMannedLane(map, mannedX + i * 2);

  const { counter } = LAYOUT.collection;
  fill(map, counter.x, counter.from, counter.x, counter.to, TileType.CollectionPoint);

  const y = LAYOUT.checkoutY;
  if (selfCheckouts > 0) buildSelfCheckoutPen(map, selfCheckouts, mannedX - 1, receiptGate);
  else fill(map, LAYOUT.penX - 1, y, mannedX - 1, y, TileType.Barrier);
  const lobby = [12, 20, 28, 36].map((x) => ({ x, y: y + 4 }));
  map.posts.push(...(selfCheckouts > 0 ? lobby.slice(0, 2) : lobby));
  for (const post of map.posts) map.set(post.x, post.y, TileType.GuardianPost);
}

function buildShell(map: TileMap): void {
  map.forEach((tile) => {
    const { x, y } = tile;
    if (x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1) {
      tile.type = TileType.Wall;
    } else if (y < LAYOUT.stagingY && x >= LAYOUT.units[0].x - 1 && x < SHOP_WIDTH) {
      tile.type = TileType.Aisle;
    }
  });
  // Double doors.
  const { entrance, exit } = LAYOUT;
  fill(map, entrance.x, entrance.y, entrance.x + 1, entrance.y, TileType.Entrance);
  fill(map, exit.x, exit.y, exit.x + 1, exit.y, TileType.Exit);
}

function buildShelving(map: TileMap): void {
  for (const unit of LAYOUT.units) {
    for (const y of LAYOUT.shelfRows) {
      setShelf(map, unit.x, y, unit.left, LEFT);
      setShelf(map, unit.x + 1, y, unit.right, RIGHT);
    }
  }
  for (const { category, from, to } of LAYOUT.backWall) {
    for (let x = from; x <= to; x++) setShelf(map, x, 1, category, DOWN);
  }
  for (const y of LAYOUT.shelfRows) {
    setShelf(map, SHOP_WIDTH - 2, y, Category.Chilled, LEFT);
  }
  for (const y of LAYOUT.produceRows) setShelf(map, 1, y, Category.Produce, RIGHT);

  // Without a food-to-go area the same fixtures hold more fruit and vegetables.
  const { wallFrom, wallTo, islandX, islandFrom, islandTo } = LAYOUT.foodToGo;
  const lunch = map.hasFoodToGo ? Category.FoodToGo : Category.Produce;
  for (let y = wallFrom; y <= wallTo; y++) setShelf(map, 1, y, lunch, RIGHT);
  for (let y = islandFrom; y <= islandTo; y++) {
    setShelf(map, islandX, y, lunch, LEFT);
    setShelf(map, islandX + 1, y, lunch, RIGHT);
  }
  for (const { x, y } of LAYOUT.produceTables) {
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      setShelf(map, x + dx, y + dy, Category.Produce);
    }
  }
}

function buildBackRooms(map: TileMap): void {
  const { wallX, dividerY, stockroomDoor, restaurantDoor, racks, tables, dock } = LAYOUT.backRooms;
  fill(map, dock.x, dock.from, dock.x, dock.to, TileType.DockDoor);
  fill(map, wallX, 1, wallX, map.height - 2, TileType.Wall);
  fill(map, wallX, dividerY, map.width - 2, dividerY, TileType.Wall);
  for (const y of [stockroomDoor, restaurantDoor]) map.set(wallX, y, TileType.Floor);
  const { freezer } = LAYOUT.backRooms;
  fill(map, wallX + 3, freezer, map.width - 3, freezer + 1, TileType.ColdStore);
  for (const y of racks) fill(map, wallX + 3, y, map.width - 3, y + 1, TileType.StockRack);
  fill(map, wallX + 3, dividerY + 1, map.width - 3, dividerY + 1, TileType.ServingCounter);
  for (const table of tables) {
    map.set(table.x, table.y, TileType.Table);
    for (const side of [-1, 1]) {
      const seat = { x: table.x + side, y: table.y };
      map.set(seat.x, seat.y, TileType.Seat);
      map.seats.push({ seat, table });
    }
  }
}

function buildMannedLane(map: TileMap, x: number): void {
  const y = LAYOUT.checkoutY;
  const machine = { x, y };
  const stand = { x: machine.x + 1, y };
  fill(map, machine.x, y - 1, machine.x, y + 1, TileType.MannedCheckout);
  map.at(stand.x, y - 1).cost = GATE_COST;
  map.lanes.push({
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
function buildSelfCheckoutPen(
  map: TileMap,
  count: number,
  railEnd: number,
  receiptGate: boolean,
): void {
  const left = LAYOUT.penX;
  const y = LAYOUT.checkoutY;
  const columns = Math.ceil(count / 2);
  const right = left + columns * 2;
  fill(map, left - 1, y - 2, railEnd, y - 2, TileType.Barrier);
  fill(map, left - 1, y + 2, right, y + 2, TileType.Barrier);
  fill(map, left - 1, y - 2, left - 1, y + 2, TileType.Barrier);
  const gate = { x: left, y: y - 2 };
  map.set(gate.x, gate.y, TileType.Floor);
  map.at(gate.x, gate.y).cost = GATE_COST;

  // Space saved by the compact pen goes to a customer service desk.
  if (railEnd - right >= 8) {
    fill(map, right + 4, y - 2, Math.min(right + 12, railEnd - 1), y - 1, TileType.Kiosk);
  }

  const queue = snakeQueue({ x: left, y: y - 3 }, Math.min(8, Math.max(3, columns * 2)), 4);
  const spots = Array.from({ length: count }, (_, i) => {
    const x = left + 1 + (i % columns) * 2;
    const side = i < columns ? -1 : 1;
    return { machine: { x, y: y + side * 2 }, stand: { x, y: y + side }, assist: { x, y } };
  });
  for (const { machine, stand } of spots) {
    map.set(machine.x, machine.y, TileType.SelfCheckout);
    // Walk down the middle of the corridor rather than through people using the machines.
    map.at(stand.x, stand.y).cost = 3;
  }
  if (receiptGate) {
    fill(map, right + 1, y - 1, right + 1, y + 1, TileType.Barrier);
    map.set(right + 1, y, TileType.ReceiptGate);
    map.set(right + 1, y + 2, TileType.Barrier);
    map.gateQueue = Array.from({ length: columns * 2 }, (_, i) => ({ x: right - i, y }));
  }
  for (const spot of spots) {
    const inside = map.findPath(gate, spot.stand) ?? [];
    map.lanes.push({
      ...spot,
      kind: CheckoutKind.Self,
      approach: [gate, ...inside],
      queue,
    });
  }
  map.posts.push(
    { x: receiptGate ? right : right + 1, y: receiptGate ? y - 1 : y },
    { x: left, y: y + 1 },
  );
}

function fill(map: TileMap, x0: number, y0: number, x1: number, y1: number, type: TileType): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) map.set(x, y, type);
  }
}

function setShelf(map: TileMap, x: number, y: number, category: Category, facing?: Point): void {
  const tile = map.at(x, y);
  Object.assign(tile, { type: TileType.Shelf, category, facing, stock: STOCK.shelfCapacity });
  map.shelves.push(tile);
}

/** Waiting positions that run right, then back left one row further up, and so on. */
function snakeQueue(start: Point, width: number, rows: number): Point[] {
  return Array.from({ length: width * rows }, (_, i) => {
    const row = Math.floor(i / width);
    const along = i % width;
    return { x: start.x + (row % 2 === 0 ? along : width - 1 - along), y: start.y - row };
  });
}
