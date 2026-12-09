import { STOCK } from '../data';
import { TileType } from '../sim/types';
import type { Tile, TileMap } from '../tileMap';
import { project } from '../utils';
import { box } from './iso';
import type { Ctx } from './paint';

import {
  drawBaggingScale,
  drawKiosk,
  drawMannedCheckout,
  drawRailing,
  drawSelfCheckout,
} from './storeArt/checkouts';
import {
  drawColdStore,
  drawCollectionPoint,
  drawGatePosts,
  drawServingCounter,
  drawStockRack,
  drawTable,
} from './storeArt/rooms';
import { drawShelf } from './storeArt/shelves';

export { COUNTER_HEIGHT, LAMP_HEIGHT } from './storeArt/checkouts';
export { GATE_HEIGHT } from './storeArt/rooms';
export { WALL_HEIGHT, drawBackWalls, drawFrontWalls } from './storeArt/walls';

const INNER_WALL_HEIGHT = 20;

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
      drawCollectionPoint(ctx);
      break;
    default:
      break;
  }
}
