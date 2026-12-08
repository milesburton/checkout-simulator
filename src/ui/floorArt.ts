import { SHOP_WIDTH, TILE_SIZE as S } from '../data';
import { CheckoutKind, TileType } from '../sim/types';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { circle, line, noise, rect } from './paint';
import type { Ctx } from './paint';

/** Resolution of the cached floor, in canvas pixels per floor unit. */
const DETAIL = 2;

/** Paints the floor flat, as seen from straight above. The renderer projects the finished image. */
export function paintFloor(map: TileMap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = map.width * S * DETAIL;
  canvas.height = map.height * S * DETAIL;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.scale(DETAIL, DETAIL);
  map.forEach((tile) => drawFloor(ctx, tile));
  drawFloorMarkings(ctx, map);
  drawCeilingLight(ctx, map);
  drawContactShadows(ctx, map);
  return canvas;
}

function drawFloor(ctx: Ctx, { x, y }: Tile): void {
  const px = x * S;
  const py = y * S;
  const tone = noise(x, y);
  if (x < LAYOUT.units[0].x - 2 && y < 9) {
    // Wood-effect planks in the fresh produce department.
    for (let plank = 0; plank < 4; plank++) {
      const shade = 60 + noise(x >> 1, y * 4 + plank, 3) * 7;
      rect(ctx, px, py + plank * 8, S, 8, `hsl(32 27% ${shade}%)`);
      rect(ctx, px, py + plank * 8, S, 0.6, 'rgba(60, 35, 15, 0.28)');
    }
    return;
  }
  if (x >= SHOP_WIDTH) {
    // Bare concrete in the stockroom, chequered vinyl in the staff restaurant.
    const restaurant = y >= LAYOUT.backRooms.dividerY;
    const light = restaurant ? ((x + y) % 2 ? 80 : 72) : 66 + tone * 3;
    rect(ctx, px, py, S, S, restaurant ? `hsl(200 22% ${light}%)` : `hsl(40 4% ${light}%)`);
    return;
  }
  rect(ctx, px, py, S, S, `hsl(42 12% ${85 + tone * 2.5}%)`);
  // Terrazzo flecks.
  for (let i = 0; i < 9; i++) {
    const fleck = noise(x, y, i + 20);
    rect(
      ctx,
      px + noise(x, y, i + 40) * 31,
      py + noise(x, y, i + 60) * 31,
      0.7 + fleck,
      0.7 + fleck * 0.6,
      fleck > 0.5 ? 'rgba(90, 84, 74, 0.2)' : 'rgba(255, 255, 255, 0.6)',
    );
  }
  rect(ctx, px, py, S, 0.6, 'rgba(100, 95, 85, 0.22)');
  rect(ctx, px, py, 0.6, S, 'rgba(100, 95, 85, 0.22)');
}

function drawFloorMarkings(ctx: Ctx, map: TileMap): void {
  for (const post of map.posts) {
    const x = (post.x + 0.5) * S;
    const y = (post.y + 0.5) * S;
    circle(ctx, x, y, 13, 'rgba(245, 201, 59, 0.6)');
    circle(ctx, x, y, 10, '#e9e4d8');
    rect(ctx, x - 5, y - 1.2, 10, 2.4, '#b88d10');
    rect(ctx, x - 1.2, y - 5, 2.4, 10, '#b88d10');
  }
  const { entrance, exit } = LAYOUT;
  for (const door of [entrance, exit]) {
    // Ribbed barrier matting inside the doors.
    const x = (door.x - 1) * S;
    const y = (door.y - 2) * S;
    rect(ctx, x, y, 4 * S, 2 * S, '#4b4f52', 3);
    for (let i = 3; i < 2 * S; i += 4) rect(ctx, x + 3, y + i, 4 * S - 6, 1.4, '#5f6467');
  }
  const self = map.lanes.find((lane) => lane.kind === CheckoutKind.Self);
  if (!self) return;
  const xs = self.queue.map((slot) => slot.x);
  const ys = self.queue.map((slot) => slot.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs) + 1;
  const top = Math.min(...ys);
  const bottom = Math.max(...ys) + 1;
  rect(ctx, left * S, top * S, (right - left) * S, (bottom - top) * S, 'rgba(47, 127, 214, 0.09)');
  // A painted line through the waiting positions, ending in an arrow at the gate.
  const route = self.queue.flatMap((slot) => [(slot.x + 0.5) * S, (slot.y + 0.5) * S]);
  ctx.setLineDash([9, 7]);
  line(ctx, route, 'rgba(29, 93, 166, 0.45)', 3);
  ctx.setLineDash([]);
  const gateX = (self.queue[0].x + 0.5) * S;
  ctx.fillStyle = 'rgba(29, 93, 166, 0.7)';
  ctx.beginPath();
  ctx.moveTo(gateX - 8, bottom * S - 8);
  ctx.lineTo(gateX + 8, bottom * S - 8);
  ctx.lineTo(gateX, bottom * S + 4);
  ctx.fill();
}

/** Soft reflections of the strip lights on the polished floor. */
function drawCeilingLight(ctx: Ctx, map: TileMap): void {
  for (let x = 5; x < map.width; x += 8) {
    for (let y = 2; y < map.height; y += 7) {
      ctx.save();
      ctx.translate(x * S, y * S);
      ctx.scale(1, 1.9);
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 72);
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      rect(ctx, -72, -72, 144, 144, glow);
      ctx.restore();
    }
  }
}

/** Footprint of whatever stands on a tile, as [x, y, width, depth] within it. */
const FOOTPRINTS: Partial<Record<TileType, readonly [number, number, number, number]>> = {
  [TileType.Shelf]: [0, 0, 1, 1],
  [TileType.Wall]: [0, 0, 1, 1],
  [TileType.StockRack]: [0, 0, 1, 1],
  [TileType.ColdStore]: [0, 0, 1, 1],
  [TileType.Table]: [0.1, 0.1, 0.8, 0.8],
  [TileType.ServingCounter]: [0, 0, 1, 0.8],
  [TileType.CollectionPoint]: [0.2, 0, 0.6, 1],
  [TileType.Kiosk]: [0, 0.35, 1, 0.55],
  [TileType.MannedCheckout]: [0.42, 0, 0.58, 1],
  [TileType.SelfCheckout]: [0.12, 0.2, 0.76, 0.6],
};

function drawContactShadows(ctx: Ctx, map: TileMap): void {
  ctx.save();
  ctx.shadowColor = 'rgba(30, 25, 20, 0.5)';
  // Canvas shadows ignore the transform, so they are scaled by hand.
  ctx.shadowBlur = 9 * DETAIL;
  ctx.shadowOffsetX = 4 * DETAIL;
  ctx.shadowOffsetY = 4 * DETAIL;
  ctx.fillStyle = '#8b877e';
  ctx.beginPath();
  map.forEach(({ x, y, type }) => {
    const footprint = FOOTPRINTS[type];
    if (!footprint) return;
    const [dx, dy, width, depth] = footprint;
    ctx.rect((x + dx) * S, (y + dy) * S, width * S, depth * S);
  });
  ctx.fill();
  ctx.restore();
}
