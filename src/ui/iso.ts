import { ISO_HALF_HEIGHT as HH, ISO_HALF_WIDTH as HW, TILE_SIZE as S } from '../data';
import type { Point } from '../sim/types';
import { project } from '../utils';
import type { Ctx } from './paint';

/**
 * Drawing solid shapes in the isometric view. Footprints are in tiles, heights in pixels. Only three
 * sides of a box can be seen: the top, the front (towards +y, lower left) and the side (towards +x,
 * lower right).
 */

const shades = new Map<string, string>();

/** Darkens (factor below 1) or lightens (above 1) a #rrggbb colour. */
export function shade(hex: string, factor: number): string {
  const key = hex + factor;
  let result = shades.get(key);
  if (!result) {
    const channels = [1, 3, 5].map((i) =>
      Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * factor)),
    );
    result = `rgb(${channels.join(',')})`;
    shades.set(key, result);
  }
  return result;
}

export function polygon(ctx: Ctx, points: readonly Point[], fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  ctx.closePath();
  ctx.fill();
}

/** A box on the grid with its far corner at (x, y, z). */
export function box(
  ctx: Ctx,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  height: number,
  colour: string,
): void {
  const x1 = x + width;
  const y1 = y + depth;
  const top = z + height;
  polygon(
    ctx,
    [project(x, y1, top), project(x1, y1, top), project(x1, y1, z), project(x, y1, z)],
    shade(colour, 0.88),
  );
  polygon(
    ctx,
    [project(x1, y1, top), project(x1, y, top), project(x1, y, z), project(x1, y1, z)],
    shade(colour, 0.7),
  );
  polygon(
    ctx,
    [project(x, y, top), project(x1, y, top), project(x1, y1, top), project(x, y1, top)],
    colour,
  );
}

/** Lets `draw` work in flat floor units (32 to a tile) on a horizontal surface. */
export function onTop(ctx: Ctx, x: number, y: number, z: number, draw: () => void): void {
  const origin = project(x, y, z);
  ctx.save();
  ctx.transform(HW / S, HH / S, -HW / S, HH / S, origin.x, origin.y);
  draw();
  ctx.restore();
}

/** Lets `draw` work on a front face: across from x in units of 32 to a tile, and down in pixels. */
export function onFront(ctx: Ctx, x: number, y: number, top: number, draw: () => void): void {
  const origin = project(x, y, top);
  ctx.save();
  ctx.transform(HW / S, HH / S, 0, 1, origin.x, origin.y);
  draw();
  ctx.restore();
}

/** As onFront, for a side face. (x, y) is its near end, which is on the left as you look at it. */
export function onSide(ctx: Ctx, x: number, y: number, top: number, draw: () => void): void {
  const origin = project(x, y, top);
  ctx.save();
  ctx.transform(HW / S, -HH / S, 0, 1, origin.x, origin.y);
  draw();
  ctx.restore();
}

/** A box turned to any heading, standing at height `z` with its middle above `centre`. */
export function turnedBox(
  ctx: Ctx,
  centre: Point,
  heading: number,
  length: number,
  width: number,
  z: number,
  height: number,
  colour: string,
  alpha = 1,
): void {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const corners = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].map(([f, s]) => ({
    x: centre.x + (cos * f * length - sin * s * width) / 2,
    y: centre.y + (sin * f * length + cos * s * width) / 2,
  }));
  ctx.globalAlpha = alpha;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4];
    // Outward normal of this side. Sides turned away from the viewer are hidden.
    const nx = (a.x + b.x) / 2 - centre.x;
    const ny = (a.y + b.y) / 2 - centre.y;
    if (nx + ny <= 0) return;
    const light = 0.72 + 0.18 * Math.max(0, ny / Math.hypot(nx, ny));
    polygon(
      ctx,
      [
        project(a.x, a.y, z + height),
        project(b.x, b.y, z + height),
        project(b.x, b.y, z),
        project(a.x, a.y, z),
      ],
      // Rounded so that the shade cache stays small while people turn.
      shade(colour, Math.round(light * 20) / 20),
    );
  });
  polygon(
    ctx,
    corners.map((corner) => project(corner.x, corner.y, z + height)),
    colour,
  );
  ctx.globalAlpha = 1;
}

/** A pre-rendered picture. (originX, originY) is the point that lands on the given position. */
export class Sprite {
  private readonly canvas = document.createElement('canvas');

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly originX: number,
    private readonly originY: number,
    paint: (ctx: Ctx) => void,
    detail = 2,
  ) {
    this.canvas.width = Math.ceil(width * detail);
    this.canvas.height = Math.ceil(height * detail);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    ctx.scale(detail, detail);
    ctx.translate(originX, originY);
    paint(ctx);
  }

  draw(ctx: Ctx, x: number, y: number): void {
    ctx.drawImage(this.canvas, x - this.originX, y - this.originY, this.width, this.height);
  }
}
