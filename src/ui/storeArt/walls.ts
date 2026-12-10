import { SHOP_WIDTH, TILE_SIZE as S } from '../../data';
import { LAYOUT } from '../../tileMap';
import type { TileMap } from '../../tileMap';
import { project } from '../../utils';
import { box, onFront, onSide, polygon } from '../iso';
import { FONT, line, rect } from '../paint';
import type { Ctx } from '../paint';

/** The outer walls of the store, with the department names painted along them. */

export const WALL_HEIGHT = 84;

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
  // Over the counter for app orders and the couriers waiting at it, just inside the door.
  const { counter } = LAYOUT.collection;
  const banner = { from: counter.from - 1, to: counter.to + 2 };
  onSide(ctx, 1, banner.to, WALL_HEIGHT, () => {
    const length = (banner.to - banner.from) * S;
    rect(ctx, 8, 8, length - 16, 26, '#0b7f79', 3);
    wallSign(ctx, 'Order collection', length / 2);
  });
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
