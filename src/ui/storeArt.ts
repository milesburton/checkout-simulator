import { SHOP_WIDTH, STOCK, TILE_SIZE as S } from '../data';
import { Category, TileType } from '../sim/types';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import type { Point } from '../sim/types';
import { project } from '../utils';
import { box, onFront, onSide, onTop, polygon } from './iso';
import { FONT, circle, ellipse, line, noise, pick, rect } from './paint';
import type { Ctx } from './paint';

export const WALL_HEIGHT = 84;
const INNER_WALL_HEIGHT = 20;
const AISLE_HEIGHT = 25;
const WALL_UNIT_HEIGHT = 46;

/** Size of one atlas cell: a tile's diamond plus room for the tallest fixture above it. */
const CELL = { width: 56, height: 92, originX: 28, originY: 62 };
const DETAIL = 2.5;
const COLUMNS = 22;

interface Placed {
  /** Distance towards the viewer. Things are drawn in this order. */
  depth: number;
  x: number;
  y: number;
  column: number;
  row: number;
  tile: Tile;
  /** How full the shelf was when it was last painted. */
  level: number;
}

const STOCKED: ReadonlySet<TileType> = new Set([
  TileType.Shelf,
  TileType.StockRack,
  TileType.ColdStore,
]);

/** Shelves are repainted whenever they cross one of this many levels. */
const STOCK_LEVELS = 15;

function stockLevel({ stock, type }: Tile): number {
  // Racks count how full they are, shelves count items.
  const isRack = type === TileType.StockRack || type === TileType.ColdStore;
  const share = isRack ? stock : stock / STOCK.shelfCapacity;
  return Math.ceil(share * STOCK_LEVELS) / STOCK_LEVELS;
}

/** Every fixture pre-rendered into one image, so that people can be drawn between them. */
export class Fixtures {
  readonly placed: readonly Placed[];
  private readonly atlas = document.createElement('canvas');
  private readonly ctx: Ctx;

  constructor(private readonly map: TileMap) {
    const tiles: Tile[] = [];
    map.forEach((tile) => {
      if (HAS_FIXTURE.has(tile.type) || isInnerWall(map, tile)) tiles.push(tile);
    });
    this.atlas.width = COLUMNS * CELL.width * DETAIL;
    this.atlas.height = Math.ceil(tiles.length / COLUMNS) * CELL.height * DETAIL;
    const ctx = this.atlas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');

    this.ctx = ctx;
    this.placed = tiles
      .map((tile, i) => ({
        ...project(tile.x, tile.y),
        depth: tile.x + tile.y + 1,
        column: i % COLUMNS,
        row: Math.floor(i / COLUMNS),
        tile,
        level: stockLevel(tile),
      }))
      .sort((a, b) => a.depth - b.depth);
    for (const each of this.placed) this.paint(each);
  }

  /** Repaints shelves that have visibly emptied or been filled since the last frame. */
  refresh(): void {
    for (const each of this.placed) {
      const { type } = each.tile;
      if (!STOCKED.has(type)) continue;
      const level = stockLevel(each.tile);
      if (level === each.level) continue;
      each.level = level;
      this.paint(each);
    }
  }

  private paint({ tile, column, row, level }: Placed): void {
    const { ctx } = this;
    ctx.save();
    ctx.scale(DETAIL, DETAIL);
    ctx.beginPath();
    ctx.rect(column * CELL.width, row * CELL.height, CELL.width, CELL.height);
    ctx.clip();
    ctx.clearRect(column * CELL.width, row * CELL.height, CELL.width, CELL.height);
    ctx.translate(column * CELL.width + CELL.originX, row * CELL.height + CELL.originY);
    drawFixture(ctx, this.map, tile, level);
    ctx.restore();
  }

  draw(ctx: Ctx, { x, y, column, row }: Placed): void {
    const { width, height, originX, originY } = CELL;
    ctx.drawImage(
      this.atlas,
      column * width * DETAIL,
      row * height * DETAIL,
      width * DETAIL,
      height * DETAIL,
      x - originX,
      y - originY,
      width,
      height,
    );
  }
}

const HAS_FIXTURE: ReadonlySet<TileType> = new Set([
  TileType.Shelf,
  TileType.SelfCheckout,
  TileType.MannedCheckout,
  TileType.Barrier,
  TileType.Kiosk,
  TileType.ReceiptGate,
  TileType.StockRack,
  TileType.Table,
  TileType.Seat,
  TileType.ServingCounter,
  TileType.CollectionPoint,
  TileType.ColdStore,
]);

/** Walls between the shop and the staff rooms. The outer walls are drawn separately. */
function isInnerWall(map: TileMap, { x, y, type }: Tile): boolean {
  return type === TileType.Wall && x > 0 && y > 0 && x < map.width - 1 && y < map.height - 1;
}

/** Fixtures are drawn with the tile's far corner at the origin. */
function drawFixture(ctx: Ctx, map: TileMap, tile: Tile, level: number): void {
  switch (tile.type) {
    case TileType.Shelf:
      if (tile.category) drawShelf(ctx, map, tile, tile.category, level);
      break;
    case TileType.MannedCheckout:
      drawMannedCheckout(ctx, tile);
      break;
    case TileType.SelfCheckout:
      drawSelfCheckout(ctx, tile);
      break;
    case TileType.Barrier:
      if (map.at(tile.x - 1, tile.y).type === TileType.SelfCheckout) drawBaggingScale(ctx, tile);
      else drawRailing(ctx, map, tile);
      break;
    case TileType.Kiosk:
      drawKiosk(ctx, map, tile);
      break;
    case TileType.Wall:
      box(ctx, 0, 0, 0, 1, 1, INNER_WALL_HEIGHT, '#d5d2c8');
      break;
    case TileType.ReceiptGate:
      drawGatePosts(ctx);
      break;
    case TileType.StockRack:
      drawStockRack(ctx, tile, level);
      break;
    case TileType.ColdStore:
      drawColdStore(ctx, map, tile, level);
      break;
    case TileType.Table:
      drawTable(ctx, tile);
      break;
    case TileType.Seat:
      box(ctx, 0.34, 0.34, 0, 0.32, 0.32, 8, '#8a949a');
      box(ctx, 0.28, 0.28, 8, 0.44, 0.44, 2.5, '#3f7fb5');
      break;
    case TileType.ServingCounter:
      drawServingCounter(ctx, tile);
      break;
    case TileType.CollectionPoint:
      drawCollectionPoint(ctx, tile);
      break;
    default:
      break;
  }
}

// --- Walls ---------------------------------------------------------------------------------

/** The two far walls, which stand behind everything else. */
export function drawBackWalls(ctx: Ctx, map: TileMap): void {
  const { width, height } = map;
  box(ctx, 0, 0, 0, width, 1, WALL_HEIGHT, '#d5d2c8');
  box(ctx, 0, 0, 0, 1, height, WALL_HEIGHT, '#d5d2c8');
  onFront(ctx, 1, 1, WALL_HEIGHT, () => drawWallPaint(ctx, (width - 1) * S));
  onSide(ctx, 1, height, WALL_HEIGHT, () => drawWallPaint(ctx, (height - 1) * S));

  for (const { category, from, to } of LAYOUT.backWall) {
    onFront(ctx, from, 1, WALL_HEIGHT, () => wallSign(ctx, category, ((to - from + 1) / 2) * S));
  }
  onFront(ctx, SHOP_WIDTH, 1, WALL_HEIGHT, () => {
    rect(ctx, 0, 8, (width - SHOP_WIDTH) * S, 26, '#5f676c');
    wallSign(ctx, 'Stockroom', ((width - SHOP_WIDTH) / 2) * S);
  });
  onSide(ctx, 1, 8, WALL_HEIGHT, () => wallSign(ctx, 'Fresh produce', 2.8 * S));
  if (map.hasFoodToGo) {
    const { wallFrom, wallTo } = LAYOUT.foodToGo;
    const middle = ((wallTo - wallFrom + 1) / 2) * S;
    onSide(ctx, 1, wallTo + 1, WALL_HEIGHT, () => {
      rect(ctx, 8, 8, middle * 2 - 16, 26, '#e0761f', 3);
      wallSign(ctx, 'Food to go', middle);
    });
  }
}

function drawWallPaint(ctx: Ctx, length: number): void {
  rect(ctx, 0, 0, length, WALL_HEIGHT, '#ece8dd');
  rect(ctx, 0, 8, length, 26, '#25513f');
  rect(ctx, 0, WALL_HEIGHT - 7, length, 7, '#8d8b84');
}

function wallSign(ctx: Ctx, text: string, centre: number): void {
  ctx.font = `700 19px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, centre, 21.5);
}

/** The near walls: one cut down low, one a glass shopfront, so that neither hides the store. */
export function drawFrontWalls(ctx: Ctx, map: TileMap): void {
  const { width, height } = map;
  const glassTop = 44;
  const { dock } = LAYOUT.backRooms;
  box(ctx, width - 1, 0, 0, 1, dock.from, 9, '#b9b7af');
  // Yellow posts and a ramp where lorries back up.
  box(ctx, width - 1, dock.to + 1, 0, 1, height - dock.to - 1, 9, '#b9b7af');
  for (const y of [dock.from - 0.2, dock.to + 1]) {
    box(ctx, width - 0.3, y, 0, 0.3, 0.2, 24, '#e0b02c');
  }
  const doors = [LAYOUT.entrance.x, LAYOUT.exit.x].sort((a, b) => a - b);
  let from = 0;
  for (const end of [...doors, SHOP_WIDTH]) {
    box(ctx, from, height - 0.6, 0, end - from, 0.35, 5, '#5c666b');
    polygon(
      ctx,
      [
        project(from, height - 0.4, glassTop),
        project(end, height - 0.4, glassTop),
        project(end, height - 0.4, 5),
        project(from, height - 0.4, 5),
      ],
      'rgba(175, 215, 230, 0.2)',
    );
    for (let x = from; x <= end; x += 2) upright(ctx, x, height - 0.4, glassTop);
    from = end + 2;
  }
  const left = project(0, height - 0.4, glassTop);
  box(ctx, SHOP_WIDTH, height - 1, 0, width - SHOP_WIDTH, 1, 9, '#b9b7af');
  const right = project(SHOP_WIDTH, height - 0.4, glassTop);
  line(ctx, [left.x, left.y, right.x, right.y], '#46525a', 3);
  for (const x of doors) {
    upright(ctx, x, height - 0.4, glassTop);
    upright(ctx, x + 2, height - 0.4, glassTop);
  }
}

function upright(ctx: Ctx, x: number, y: number, height: number): void {
  const foot = project(x, y);
  line(ctx, [foot.x, foot.y, foot.x, foot.y - height], 'rgba(70, 82, 90, 0.75)', 1.6);
}

// --- Shelving ------------------------------------------------------------------------------

const PACKS: Readonly<Record<Category, readonly string[]>> = {
  [Category.FoodToGo]: [
    '#e9d9ae',
    '#d8632c',
    '#5a9a45',
    '#c8352d',
    '#f3efe2',
    '#3b86c4',
    '#2d2522',
  ],
  [Category.Produce]: ['#6f9f3c', '#d6402e', '#ee8a1d', '#d9c83a'],
  [Category.Bakery]: ['#c98a3f', '#b87333', '#8f5526', '#e0b878'],
  [Category.Grocery]: ['#b8322a', '#d98b2b', '#e6dcc3', '#3f6f45', '#274f86', '#d5b33c', '#7a3b22'],
  [Category.Snacks]: ['#e2b722', '#c8352d', '#7b3f96', '#2f7fb8', '#e77a2b', '#4f9a45', '#54301c'],
  [Category.Household]: [
    '#3c8fc4',
    '#e9eef0',
    '#8c6bbd',
    '#4fb0a0',
    '#e88aa8',
    '#f2d04a',
    '#2e5f9e',
  ],
  [Category.ToiletRoll]: ['#ffffff', '#f1f4f8', '#dfe9f4', '#f7e9ef', '#8fb8dc'],
  [Category.Dairy]: ['#f7f7f2', '#e8eef5', '#3f78b5', '#4a9a5a', '#f1dc8c', '#f5f1e2', '#c9423c'],
  [Category.Chilled]: ['#c96a5a', '#e8b9a4', '#5c8a4a', '#f0e6d0', '#a8372f', '#d99a4a', '#3d4f5a'],
  [Category.Frozen]: ['#2f6fae', '#e8f1f6', '#3f9a5a', '#c43f3a', '#f0b63c', '#6fb7d8'],
  [Category.Alcohol]: ['#1f3d2a', '#5a1226', '#a8651c', '#cfdcdc', '#2a2420'],
};

const COLD: ReadonlySet<Category> = new Set([Category.Dairy, Category.Chilled, Category.FoodToGo]);
const WOODEN: ReadonlySet<Category> = new Set([Category.Bakery, Category.Alcohol]);

/** Whether a given item is still on the shelf. Each one always sells at the same point. */
type InStock = (item: number) => boolean;

function drawShelf(ctx: Ctx, map: TileMap, tile: Tile, category: Category, level: number): void {
  const { x, y, facing } = tile;
  const inStock: InStock = (item) => noise(x * 64 + item, y, 77) < level;
  if (category === Category.Produce) {
    drawProduce(ctx, x, y, facing ? 17 : 11, level, inStock);
    return;
  }
  if (category === Category.Frozen) {
    // Uprights would hide whatever stood behind them, so freezers in the middle are chests.
    const isIsland = [x - 1, x + 1].some((side) => map.at(side, y).category === Category.Frozen);
    if (facing?.x === 1 && !isIsland) drawUprightFreezer(ctx, tile, inStock);
    else drawChestFreezer(ctx, tile, map.at(x, y + 1).category !== Category.Frozen, inStock);
    return;
  }
  const againstWall = facing?.y === 1 || (category === Category.FoodToGo && x === 1);
  const height = againstWall ? WALL_UNIT_HEIGHT : AISLE_HEIGHT;
  const body = COLD.has(category) ? '#e6ebed' : WOODEN.has(category) ? '#8a6440' : '#a3a9ab';
  box(ctx, 0, 0, 0, 1, 1, height, body);

  // End panel, visible only on the last unit of a row.
  if (facing?.y !== 1) {
    onFront(ctx, 0, 1, height, () => {
      rect(ctx, 0, 0, S, 3, '#25513f');
      rect(ctx, 3, 5, S - 6, height - 9, 'rgba(255, 255, 255, 0.35)', 1);
    });
  }
  const front = (): void => drawFacing(ctx, x, y, category, height, inStock);
  if (facing?.y === 1) onFront(ctx, 0, 1, height, front);
  else if (facing?.x === 1) onSide(ctx, 1, 1, height, front);

  if (againstWall) return;
  drawTopShelf(ctx, x, y, category, height, inStock);
}

/** Stock standing on the top shelf, as solid packs or bottles. */
function drawTopShelf(
  ctx: Ctx,
  x: number,
  y: number,
  category: Category,
  height: number,
  inStock: InStock,
): void {
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      if (!inStock(50 + row * 3 + col)) continue;
      const colour = pick(PACKS[category], noise(x * 2 + (col >> 1), y * 4 + row, 6));
      const px = 0.06 + col * 0.31;
      const py = 0.03 + row * 0.245;
      if (category === Category.Alcohol) {
        const base = project(px + 0.14, py + 0.12, height);
        rect(ctx, base.x - 2.1, base.y - 7, 4.2, 7.5, colour, 1.4);
        rect(ctx, base.x - 0.9, base.y - 11, 1.8, 5, colour);
        rect(ctx, base.x - 1, base.y - 11.5, 2, 1.8, '#c9a546');
        rect(ctx, base.x - 2.1, base.y - 4.5, 4.2, 2.4, '#efe6cd');
      } else if (category === Category.Bakery) {
        const base = project(px + 0.14, py + 0.12, height + 2);
        ellipse(ctx, base.x, base.y, 5, 3.4, colour);
        ellipse(ctx, base.x - 1, base.y - 1, 2.8, 1.5, 'rgba(255, 230, 180, 0.5)');
      } else {
        const tall = 4 + noise(x * 2 + (col >> 1), y * 4 + row, 7) * 5;
        box(ctx, px, py, height, 0.27, 0.21, tall, colour);
      }
    }
  }
}

/** The side of a unit that people shop from, 32 wide and `height` tall. */
function drawFacing(
  ctx: Ctx,
  x: number,
  y: number,
  category: Category,
  height: number,
  inStock: InStock,
): void {
  const cold = COLD.has(category);
  const top = cold ? 5 : 1;
  const bottom = height - 3;
  const rows = height > 30 ? 4 : 2;
  const step = (bottom - top) / rows;
  rect(ctx, 0, 0, S, height, cold ? '#eef2f3' : WOODEN.has(category) ? '#6e4c2d' : '#74797b');
  rect(ctx, 0, top, S, bottom - top, cold ? '#8fa3ad' : '#4b4742');
  for (let row = 0; row < rows; row++) {
    const shelfTop = top + row * step;
    const left: InStock = (item) => inStock(row * 10 + item);
    if (category === Category.Alcohol) drawBottleRow(ctx, x, y, row, shelfTop, step, left);
    else if (category === Category.Bakery) drawLoafRow(ctx, x, y, row, shelfTop, step, left);
    else if (category === Category.FoodToGo) drawLunchRow(ctx, x, y, row, shelfTop, step, left);
    else if (category === Category.Dairy && row >= rows / 2)
      drawMilkRow(ctx, x, shelfTop, step, left);
    else drawPackRow(ctx, x, y, row, shelfTop, step, PACKS[category], left);
    // Shelf edge with price tickets.
    rect(ctx, 0, shelfTop + step - 1.8, S, 1.8, '#f1f2ee');
    for (let i = 0; i < 4; i++) {
      const offer = noise(x * 4 + i, y * 4 + row, 90) > 0.8;
      rect(ctx, 2 + i * 8, shelfTop + step - 1.5, 4, 1.2, offer ? '#e8c21e' : '#a9afad');
    }
  }
  if (cold) {
    const glow = ctx.createLinearGradient(0, top, 0, top + 16);
    glow.addColorStop(0, 'rgba(235, 250, 255, 0.7)');
    glow.addColorStop(1, 'rgba(235, 250, 255, 0)');
    rect(ctx, 0, top, S, 16, glow);
    if (category === Category.FoodToGo) rect(ctx, 0, 0, S, 4.5, '#e0761f');
  }
}

function drawPackRow(
  ctx: Ctx,
  x: number,
  y: number,
  row: number,
  top: number,
  step: number,
  colours: readonly string[],
  inStock: InStock,
): void {
  let offset = 0.6;
  for (let i = 0; offset < S - 3; i++) {
    // Neighbouring packs are usually the same product, as on a real shelf.
    const product = (x + y * 3) * 8 + (i >> 1);
    const width = Math.min(S - 0.4 - offset, 4 + noise(product, row, 11) * 3.5);
    if (!inStock(i)) {
      offset += width;
      continue;
    }
    const height = (step - 2.4) * (0.7 + noise(product, row, 12) * 0.3);
    const packTop = top + step - 1.8 - height;
    rect(ctx, offset, packTop, width - 0.6, height, pick(colours, noise(product, row, 5)), 0.5);
    rect(
      ctx,
      offset + 0.8,
      packTop + height * 0.3,
      width - 2.2,
      height * 0.3,
      'rgba(255, 255, 255, 0.6)',
    );
    offset += width;
  }
}

function drawBottleRow(
  ctx: Ctx,
  x: number,
  y: number,
  row: number,
  top: number,
  step: number,
  inStock: InStock,
): void {
  const base = top + step - 1.8;
  for (let i = 0; i < 6; i++) {
    if (!inStock(i)) continue;
    const colour = pick(PACKS[Category.Alcohol], noise(x * 2 + (i >> 1), y * 2 + row, 30));
    const left = 0.8 + i * 5.2;
    rect(ctx, left, base - step * 0.58, 4.2, step * 0.58, colour, 1);
    rect(ctx, left + 1.2, base - step * 0.82, 1.8, step * 0.3, colour);
    rect(ctx, left, base - step * 0.4, 4.2, step * 0.2, '#efe6cd');
  }
}

function drawLoafRow(
  ctx: Ctx,
  x: number,
  y: number,
  row: number,
  top: number,
  step: number,
  inStock: InStock,
): void {
  const crust = pick(PACKS[Category.Bakery], noise(x, y, row + 7));
  for (let i = 0; i < 4; i++) {
    if (!inStock(i)) continue;
    const cx = 4.3 + i * 7.8;
    const cy = top + step * 0.55;
    ellipse(ctx, cx, cy, 3.8, step * 0.32, crust);
    ellipse(ctx, cx - 0.6, cy - step * 0.1, 2.2, step * 0.13, 'rgba(255, 230, 180, 0.55)');
  }
}

/** Sandwich wedges up top, then pots and salads, with drinks at the bottom. */
function drawLunchRow(
  ctx: Ctx,
  x: number,
  y: number,
  row: number,
  top: number,
  step: number,
  inStock: InStock,
): void {
  const base = top + step - 1.8;
  for (let i = 0; i < 5; i++) {
    if (!inStock(i)) continue;
    const left = 0.8 + i * 6.3;
    const choice = noise(x * 5 + i, y * 5 + row, 44);
    if ((x + y + row) % 3 === 0 || row === 3) {
      const drink = pick(['#c8352d', '#3b86c4', '#e87f1f', '#4d9c4c', '#2d2522'], choice);
      rect(ctx, left + 0.8, base - step * 0.6, 3.8, step * 0.6, drink, 1);
      rect(ctx, left + 1.8, base - step * 0.8, 1.8, step * 0.25, '#f3f3ee');
      rect(ctx, left + 0.8, base - step * 0.42, 3.8, step * 0.16, 'rgba(255, 255, 255, 0.7)');
    } else {
      polygon(
        ctx,
        [
          { x: left, y: base },
          { x: left + 5.6, y: base },
          { x: left + 5.6, y: base - step * 0.72 },
        ],
        '#ecd9a8',
      );
      line(
        ctx,
        [left + 1.2, base - 0.6, left + 5.2, base - step * 0.55],
        pick(['#5a9a45', '#d8632c', '#c96a7a'], choice),
        1.3,
      );
    }
  }
}

function drawMilkRow(ctx: Ctx, x: number, top: number, step: number, inStock: InStock): void {
  const cap = pick(['#2f6fb8', '#3f9a55', '#c9382f'], noise(x >> 1, 4));
  const base = top + step - 1.8;
  for (let i = 0; i < 5; i++) {
    if (!inStock(i)) continue;
    const left = 0.8 + i * 6.3;
    rect(ctx, left, base - step * 0.62, 5.4, step * 0.62, '#fbfcfa', 1);
    rect(ctx, left + 1.5, base - step * 0.78, 2.4, step * 0.2, cap);
    rect(ctx, left, base - step * 0.34, 5.4, step * 0.14, cap);
  }
}

/** Chest freezer, open at the top: you look down past the rim at the packs inside. */
function drawChestFreezer(ctx: Ctx, tile: Tile, isEnd: boolean, inStock: InStock): void {
  const { x, y } = tile;
  const height = 19;
  const floor = 6;
  const rim = 0.1;
  const back = isEnd ? 1 - rim : 1;
  box(ctx, 0, 0, 0, 1, 1, height, '#e3e9ec');
  // The far inside wall, the floor, and the shadow that the near wall casts on it.
  const inside = (px: number, py: number, z: number): Point => project(px, py, z);
  ctx.save();
  ctx.beginPath();
  [
    inside(rim, 0, height),
    inside(1 - rim, 0, height),
    inside(1 - rim, back, height),
    inside(rim, back, height),
  ].forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  ctx.clip();
  polygon(
    ctx,
    [inside(0, 0, floor), inside(1, 0, floor), inside(1, 1, floor), inside(0, 1, floor)],
    '#2b4654',
  );
  polygon(
    ctx,
    [inside(rim, 0, height), inside(rim, 1, height), inside(rim, 1, floor), inside(rim, 0, floor)],
    '#a9c8d6',
  );
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if (!inStock(row * 3 + col)) continue;
      const colour = pick(PACKS[Category.Frozen], noise(x * 3 + (col >> 1), y * 3 + row));
      const tall = 5 + noise(x * 3 + col, y * 3 + row, 14) * 5.5;
      const px = rim + 0.03 + col * 0.26;
      const py = 0.03 + row * 0.325;
      box(ctx, px, py, floor, 0.23, 0.28, tall, colour);
      onTop(ctx, px, py, floor + tall, () => rect(ctx, 1.4, 2, 4.6, 3, 'rgba(255,255,255,0.65)'));
    }
  }
  // Cold mist lying over the stock.
  polygon(
    ctx,
    [inside(0, 0, 13), inside(1, 0, 13), inside(1, 1, 13), inside(0, 1, 13)],
    'rgba(215, 240, 250, 0.16)',
  );
  ctx.restore();

  // A curved glass lid on a frame, slid half open on every other unit.
  const glassFrom = y % 2 === 0 ? 0 : 0.5;
  const arch = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    across: rim + t * (1 - rim * 2),
    z: height + 1 + Math.sin(t * Math.PI) * 4.5,
  }));
  for (let i = 0; i < arch.length - 1; i++) {
    const [a, b] = [arch[i], arch[i + 1]];
    polygon(
      ctx,
      [
        project(a.across, glassFrom, a.z),
        project(b.across, glassFrom, b.z),
        project(b.across, 1, b.z),
        project(a.across, 1, a.z),
      ],
      i === 1 ? 'rgba(255, 255, 255, 0.42)' : 'rgba(190, 228, 244, 0.22)',
    );
  }
  for (const end of [glassFrom, 1]) {
    const frame = arch.flatMap(({ across, z }) => {
      const point = project(across, end, z);
      return [point.x, point.y];
    });
    line(ctx, frame, '#6f8089', 1.1);
  }
  for (const across of [rim, 1 - rim]) {
    const from = project(across, 0, height + 0.6);
    const to = project(across, 1, height + 0.6);
    line(ctx, [from.x, from.y, to.x, to.y], '#f7fafb', 1.6);
  }
  onSide(ctx, 1, 1, height, () => {
    rect(ctx, 0, 2, S, 2.6, '#2f7fc0');
    rect(ctx, 0, 6, S, height - 12, 'rgba(255, 255, 255, 0.18)');
    rect(ctx, 0, height - 4.5, S, 4.5, '#4c5960');
    for (let i = 2; i < S; i += 4) rect(ctx, i, height - 3.5, 2.4, 2, '#20282c');
  });
  if (!isEnd) return;
  onFront(ctx, 0, 1, height, () => {
    rect(ctx, 0, 2, S, 2.6, '#2f7fc0');
    rect(ctx, 5, 7.5, S - 10, 5, '#cfe6f2', 1);
    rect(ctx, 0, height - 4.5, S, 4.5, '#4c5960');
  });
}

/** Tall freezer with a glass door: lit shelves set back behind the frame. */
function drawUprightFreezer(ctx: Ctx, { x, y }: Tile, inStock: InStock): void {
  const height = 36;
  const setBack = 0.2;
  box(ctx, 0, 0, 0, 1, 1, height, '#dfe5e8');
  const doorTop = height - 6;
  ctx.save();
  // Everything inside is seen through the doorway.
  ctx.beginPath();
  [
    project(1, 0.94, doorTop),
    project(1, 0.06, doorTop),
    project(1, 0.06, 4),
    project(1, 0.94, 4),
  ].forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  ctx.clip();
  onSide(ctx, 1 - setBack, 1.3, height + 8, () => rect(ctx, -S, 0, S * 3, height + 16, '#9fc6d8'));
  for (let shelf = 0; shelf < 3; shelf++) {
    const z = 4.5 + shelf * 8.6;
    box(ctx, 1 - setBack, -0.2, z - 1, setBack, 1.4, 1, '#f3f8fa');
    for (let i = 0; i < 4; i++) {
      if (!inStock(shelf * 4 + i)) continue;
      const product = noise(x * 4 + (i >> 1), y * 4 + shelf, 15);
      const colour = pick(PACKS[Category.Frozen], product);
      const py = 0.06 + i * 0.225;
      box(ctx, 1 - setBack + 0.02, py, z, 0.13, 0.19, 4.6 + product * 2.2, colour);
    }
  }
  ctx.restore();
  onSide(ctx, 1, 1, height, () => {
    // Illuminated sign, door frame, handle, and the reflection on the glass.
    rect(ctx, 0, 0, S, 5, '#2f7fc0');
    rect(ctx, 3, 1.6, S - 6, 1.8, '#d8f0ff', 0.8);
    rect(ctx, 0, 5, 2, height - 8, '#57666e');
    rect(ctx, S - 2, 5, 2, height - 8, '#57666e');
    rect(ctx, 2, 6, S - 4, height - 10, 'rgba(205, 236, 250, 0.16)');
    polygon(
      ctx,
      [
        { x: 9, y: 6 },
        { x: 15, y: 6 },
        { x: 8, y: height - 4 },
        { x: 2, y: height - 4 },
      ],
      'rgba(255, 255, 255, 0.24)',
    );
    rect(ctx, S - 5, 14, 1.5, 10, '#f5f8f9', 0.7);
    rect(ctx, 0, height - 4, S, 4, '#3d484e');
  });
  // Vent and motor housing on the roof.
  box(ctx, 0.2, 0.12, height, 0.5, 0.76, 3, '#b9c3c8');
  onTop(ctx, 0.2, 0.12, height + 3, () => {
    for (let i = 3; i < 22; i += 4) rect(ctx, 2, i, 12, 1.6, '#6f7c83');
  });
}

const FRUIT: readonly (readonly [string, string])[] = [
  ['#c8322b', '#f08a78'], // apples
  ['#ee8a1d', '#ffc676'], // oranges
  ['#7fb23a', '#c4e27f'], // limes
  ['#8e1f2d', '#d66a72'], // plums
  ['#d9c83a', '#fbf2a0'], // lemons
  ['#b98a54', '#ddb98a'], // potatoes
  ['#d6402e', '#ff9c84'], // tomatoes
];

function drawProduce(
  ctx: Ctx,
  x: number,
  y: number,
  height: number,
  level: number,
  inStock: InStock,
): void {
  box(ctx, 0, 0, 0, 1, 1, height, '#a5773f');
  for (const face of [onFront, onSide]) {
    face(ctx, face === onFront ? 0 : 1, 1, height, () => {
      for (let i = 3.5; i < height; i += 4) rect(ctx, 0, i, S, 0.9, 'rgba(60, 35, 10, 0.45)');
    });
  }
  onTop(ctx, 0, 0, height, () => rect(ctx, 2, 2, S - 4, S - 4, '#5d3d20'));
  const leafy = noise(x, y, 8) > 0.68;
  const [base, shine] = leafy ? ['#69a544', '#b9dd8c'] : pick(FRUIT, noise(x, y, 2));
  const perSide = leafy ? 3 : 5;
  const radius = leafy ? 5 : 3;
  for (let row = 0; row < perSide; row++) {
    for (let col = 0; col < perSide; col++) {
      if (!inStock(row * perSide + col)) continue;
      const u = (col + 0.5) / perSide;
      const v = (row + 0.5) / perSide;
      // Heaped up towards the middle.
      const heap = 5 * level * (1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 1.6);
      const spot = project(u, v, height + 1 + heap + noise(x * 5 + col, y * 5 + row));
      circle(ctx, spot.x + 0.4, spot.y + 0.9, radius, 'rgba(40, 15, 0, 0.35)');
      circle(ctx, spot.x, spot.y, radius - 0.2, base);
      circle(ctx, spot.x - radius * 0.3, spot.y - radius * 0.35, radius * 0.38, shine);
      if (leafy) circle(ctx, spot.x + 1, spot.y + 1, 1.8, '#8cc261');
    }
  }
}

// --- Checkouts -----------------------------------------------------------------------------

/** Height of the belt, which the renderer needs for putting shopping on it. */
export const COUNTER_HEIGHT = 14;
/** Where the status lamps are, above the middle of the machine. */
export const LAMP_HEIGHT = { self: 41, manned: 46 } as const;

/** Three tiles: the loading belt at the far end, the scanner, then bagging at the near end. */
function drawMannedCheckout(ctx: Ctx, { y }: Tile): void {
  const part = y - LAYOUT.checkoutY;
  box(ctx, 0.42, 0, 0, 0.58, 1, COUNTER_HEIGHT, '#d4d8d4');
  onSide(ctx, 1, 1, COUNTER_HEIGHT, () => rect(ctx, 0, 2, S, 3, '#2f9e55'));
  onTop(ctx, 0.42, 0, COUNTER_HEIGHT, () => {
    if (part < 1) {
      const end = part === 0 ? 14 : S;
      rect(ctx, 3, part < 0 ? 2 : 0, 13, part < 0 ? end - 2 : end, '#2b2e30');
      for (let i = 3; i < end; i += 4) rect(ctx, 3, i, 13, 0.8, '#45494b');
    }
    if (part === 0) {
      rect(ctx, 3, 17, 13, 11, '#16222b', 1);
      line(ctx, [5, 22.5, 14, 22.5], '#e0382d', 1.2);
    }
  });
  if (part === 0) {
    box(ctx, 0.46, 0.5, COUNTER_HEIGHT, 0.08, 0.34, 13, '#2a3135');
    onSide(ctx, 0.54, 0.84, COUNTER_HEIGHT + 13, () => rect(ctx, 1.4, 1.5, 8.2, 7, '#7fc4a0'));
  }
  if (part === 1) {
    box(ctx, 0.56, 0.12, COUNTER_HEIGHT, 0.26, 0.28, 9, '#e8dcc0');
    box(ctx, 0.56, 0.54, COUNTER_HEIGHT, 0.26, 0.28, 8, '#4d8f5b');
  }
  if (part === -1) {
    const foot = project(0.5, 0.12, COUNTER_HEIGHT);
    line(ctx, [foot.x, foot.y, foot.x, foot.y - 30], '#59636a', 1.8);
  }
}

function drawSelfCheckout(ctx: Ctx, { y }: Tile): void {
  const facesViewer = y < LAYOUT.checkoutY;
  box(ctx, 0.12, 0.2, 0, 0.76, 0.6, 15, '#4a545b');
  box(ctx, 0.12, 0.2, 15, 0.76, 0.6, 1.6, '#aeb7bb');
  onFront(ctx, 0.12, 0.8, 13, () => rect(ctx, 0, 0, 24.3, 2.4, '#2f7fd6'));
  onTop(ctx, 0.12, 0.2, 16.6, () => {
    const front = facesViewer ? 10 : 2;
    rect(ctx, 3, front, 12, 7, '#15212a', 1);
    line(ctx, [4, front + 3.5, 14, front + 3.5], '#e0382d', 1);
    rect(ctx, 18, front, 4.5, 7, '#1c2226', 1);
  });
  const panelY = facesViewer ? 0.24 : 0.66;
  box(ctx, 0.2, panelY, 16.6, 0.6, 0.1, 17, '#2a3238');
  if (!facesViewer) {
    onFront(ctx, 0.2, panelY + 0.1, 33.6, () => {
      rect(ctx, 2, 2, 15.2, 12, '#2f7fd6', 1);
      rect(ctx, 4.5, 6.5, 10, 2.5, '#ffffff');
    });
  }
  const foot = project(0.5, panelY + 0.05, 33);
  line(ctx, [foot.x, foot.y, foot.x, foot.y - 8], '#59636a', 1.6);
}

function drawBaggingScale(ctx: Ctx, { x, y }: Tile): void {
  box(ctx, 0.02, 0.22, 0, 0.72, 0.56, 12, '#7f898e');
  box(ctx, 0.02, 0.22, 12, 0.72, 0.56, 1.5, '#d5dcdf');
  box(ctx, 0.2, 0.32, 13.5, 0.34, 0.3, 9, noise(x, y) > 0.5 ? '#e6d9ba' : '#c9d8cb');
}

function drawRailing(ctx: Ctx, map: TileMap, { x, y }: Tile): void {
  const joins = (dx: number, dy: number): boolean => {
    const { type } = map.at(x + dx, y + dy);
    return type === TileType.Barrier || type === TileType.SelfCheckout || type === TileType.Kiosk;
  };
  for (const height of [7, 14]) {
    const centre = project(0.5, 0.5, height);
    for (const [dx, dy] of [
      [-1, 0],
      [0, -1],
      [1, 0],
      [0, 1],
    ]) {
      if (!joins(dx, dy)) continue;
      const end = project(0.5 + dx / 2, 0.5 + dy / 2, height);
      line(ctx, [centre.x, centre.y, end.x, end.y], '#78838a', 2.2);
      line(ctx, [centre.x, centre.y - 0.6, end.x, end.y - 0.6], '#dfe5e8', 0.8);
    }
  }
  const foot = project(0.5, 0.5);
  rect(ctx, foot.x - 1.5, foot.y - 15, 3, 15, '#69747b');
  rect(ctx, foot.x - 1.5, foot.y - 15, 1.1, 15, '#c8d0d4');
}

function drawKiosk(ctx: Ctx, map: TileMap, { x, y }: Tile): void {
  if (map.at(x, y + 1).type === TileType.Kiosk) {
    // Back counter: newspapers, parcels and gift cards.
    box(ctx, 0, 0, 0, 1, 0.45, 30, '#8a6440');
    onFront(ctx, 0, 0.45, 30, () => {
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 4; i++) {
          const colours = ['#d9534f', '#f0ead8', '#4b86c2', '#e7b93c', '#79a65a'];
          rect(ctx, 1 + i * 7.8, 2 + row * 9, 6.6, 7, pick(colours, noise(x * 4 + i, row, 3)), 0.6);
        }
      }
    });
    return;
  }
  box(ctx, 0, 0.35, 0, 1, 0.55, 17, '#c3935c');
  onFront(ctx, 0, 0.9, 17, () => {
    rect(ctx, 0, 0, S, 2, '#e2bd8d');
    rect(ctx, 0, 5, S, 5, '#25513f');
  });
  if (x % 3 === 0) box(ctx, 0.3, 0.5, 17, 0.4, 0.1, 9, '#23282c');
}

// --- Receipt barrier and staff rooms -------------------------------------------------------

/** The flap between the posts moves, so the renderer draws it. */
export const GATE_HEIGHT = 18;

function drawGatePosts(ctx: Ctx): void {
  for (const y of [0.02, 0.8]) {
    box(ctx, 0.15, y, 0, 0.7, 0.18, GATE_HEIGHT, '#b9c2c7');
    box(ctx, 0.15, y, GATE_HEIGHT, 0.7, 0.18, 1.5, '#2f7fd6');
  }
  // The reader, with its scanning window.
  box(ctx, 0.2, 0.82, GATE_HEIGHT + 1.5, 0.22, 0.14, 6, '#20272c');
}

function drawStockRack(ctx: Ctx, { x, y }: Tile, level: number): void {
  for (let shelf = 0; shelf < 2; shelf++) {
    const z = shelf * 20;
    box(ctx, 0, 0, z, 1, 1, 2, '#c47a35');
    for (const [dx, dy] of [
      [0.05, 0.05],
      [0.52, 0.05],
      [0.05, 0.52],
      [0.52, 0.52],
    ]) {
      const salt = dx * 10 + dy * 100;
      if (noise(x, y, shelf * 7 + salt) >= level) continue;
      const tint = pick(['#b98d5c', '#c79c6b', '#a87c4c', '#d9d4c4'], noise(x, y, shelf + salt));
      const tall = 9 + noise(x, y, shelf * 3 + salt) * 7;
      box(ctx, dx, dy, z + 2, 0.42, 0.42, tall, tint);
      onSide(ctx, dx + 0.42, dy + 0.42, z + 2 + tall, () => rect(ctx, 5, 0, 2.6, tall, '#e3cfa8'));
    }
  }
  for (const [px, py] of [
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    const foot = project(px, py);
    line(ctx, [foot.x, foot.y, foot.x, foot.y - 40], '#2f5c94', 1.8);
  }
}

function drawTable(ctx: Ctx, { x, y }: Tile): void {
  box(ctx, 0.43, 0.43, 0, 0.14, 0.14, 13, '#7d878c');
  box(ctx, 0.06, 0.06, 13, 0.88, 0.88, 2, '#d2a873');
  onTop(ctx, 0, 0, 15, () => {
    circle(ctx, 9, 16, 5.5, '#f4f4f0');
    circle(ctx, 9, 16, 3.4, noise(x, y) > 0.5 ? '#c9803a' : '#79a65a');
    circle(ctx, 23, 13, 5.5, '#f4f4f0');
  });
  box(ctx, 0.62, 0.62, 15, 0.12, 0.12, 4, '#b3402f');
}

function drawServingCounter(ctx: Ctx, { x }: Tile): void {
  box(ctx, 0, 0, 0, 1, 0.8, 17, '#b9c2c7');
  onTop(ctx, 0, 0, 17, () => {
    const dish = pick(['#c9803a', '#8fae4a', '#d9b24a', '#b3402f'], noise(x, 5));
    rect(ctx, 3, 5, 26, 15, '#7d888e', 1);
    rect(ctx, 5, 7, 22, 11, dish, 1);
  });
  onFront(ctx, 0, 0.8, 17, () => rect(ctx, 0, 4, S, 6, '#3f7fb5'));
}

/** A counter with orders bagged up and waiting. */
function drawCollectionPoint(ctx: Ctx, { x, y }: Tile): void {
  box(ctx, 0.2, 0, 0, 0.6, 1, 17, '#e9ecec');
  onSide(ctx, 0.8, 1, 17, () => rect(ctx, 0, 3, S, 8, '#12b5ad'));
  for (let i = 0; i < 2; i++) {
    if (noise(x, y, i) < 0.25) continue;
    const at = 0.1 + i * 0.48;
    box(ctx, 0.32, at, 17, 0.28, 0.3, 9 + noise(x, y, i + 4) * 4, '#c99a62');
    box(ctx, 0.4, at + 0.08, 17 + 12, 0.12, 0.12, 1.5, '#ffffff');
  }
}

/** Walk-in freezer, cut away at the top and front so that its contents show. */
function drawColdStore(ctx: Ctx, map: TileMap, { x, y }: Tile, level: number): void {
  box(ctx, 0, 0, 0, 1, 1, 3, '#dcebf3');
  const isBack = map.at(x, y + 1).type === TileType.ColdStore;
  if (isBack) box(ctx, 0, 0, 3, 1, 0.1, 37, '#f1f7fa');
  if (map.at(x - 1, y).type !== TileType.ColdStore) box(ctx, 0, 0, 3, 0.1, 1, 37, '#e6eff4');
  for (let i = 0; i < 8; i++) {
    if (noise(x * 8 + i, y, 91) >= level) continue;
    const dx = 0.12 + (i % 2) * 0.43;
    const dy = 0.12 + (Math.floor(i / 2) % 2) * 0.43;
    const z = 3 + Math.floor(i / 4) * 13;
    const tint = pick(['#9fd0e8', '#dcecf4', '#6fb1d4', '#c3dde9'], noise(x, y, i));
    box(ctx, dx, dy, z, 0.4, 0.4, 12, tint);
  }
  if (isBack) return;
  // Plastic strip curtain along the front.
  onFront(ctx, 0, 1, 40, () => {
    rect(ctx, 0, 0, S, 4, '#3f7fb5');
    for (let i = 0; i < 5; i++) rect(ctx, i * 6.4 + 0.6, 4, 4.6, 33, 'rgba(205, 232, 245, 0.28)');
  });
}
