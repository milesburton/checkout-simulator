import { TILE_SIZE as S } from '../../data';
import { Category } from '../../sim/types';
import type { Tile, TileMap } from '../../tileMap';
import { project } from '../../utils';
import { box, onFront, onSide, polygon } from '../iso';
import { ellipse, line, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import { drawChestFreezer, drawUprightFreezer } from './freezers';
import { PACKS } from './packs';
import type { InStock } from './packs';
import { drawProduce } from './produce';

/** Shelving units and what is on them. Fresh produce and freezers are drawn in their own modules. */

const AISLE_HEIGHT = 25;
const WALL_UNIT_HEIGHT = 46;

const COLD: ReadonlySet<Category> = new Set([Category.Dairy, Category.Chilled, Category.FoodToGo]);
const WOODEN: ReadonlySet<Category> = new Set([Category.Bakery, Category.Alcohol]);

export function drawShelf(
  ctx: Ctx,
  map: TileMap,
  tile: Tile,
  category: Category,
  level: number,
): void {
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
