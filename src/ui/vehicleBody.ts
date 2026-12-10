import { TILE_SIZE as S } from '../data';
import type { Point } from '../sim/types';
import { project } from '../utils';
import { turnedBox } from './iso';
import { circle } from './paint';
import type { Ctx } from './paint';

/** Drawing helpers shared by every kind of vehicle. */

/** Helpers for a body of a given size, centred on the origin and facing `heading`. */
export class Body {
  private readonly cos: number;
  private readonly sin: number;

  constructor(
    private readonly ctx: Ctx,
    readonly heading: number,
    readonly length: number,
    readonly width: number,
  ) {
    this.cos = Math.cos(heading);
    this.sin = Math.sin(heading);
  }

  /** Floor position `forward` and `side` tiles from the middle. */
  floor(forward: number, side: number): Point {
    return {
      x: this.cos * forward - this.sin * side,
      y: this.sin * forward + this.cos * side,
    };
  }

  point(forward: number, side: number, z: number): Point {
    const { x, y } = this.floor(forward, side);
    return project(x, y, z);
  }

  shadow(): void {
    this.ctx.save();
    this.ctx.translate(2, 2);
    const { heading, length, width } = this;
    turnedBox(this.ctx, { x: 0, y: 0 }, heading, length + 0.1, width + 0.15, 0, 0, '#000000', 0.32);
    this.ctx.restore();
  }

  box(
    from: number,
    to: number,
    width: number,
    z: number,
    height: number,
    colour: string,
    side = 0,
  ): void {
    const centre = this.floor((from + to) / 2, side);
    turnedBox(this.ctx, centre, this.heading, to - from, width, z, height, colour);
  }

  /**
   * Draws on whichever long side faces the viewer, in floor units along and pixels down from `top`.
   * `fromFront` converts a distance from the front, and `mirrored` is true if text needs turning.
   */
  onSide(top: number, draw: (forward: (tiles: number) => number) => void): void {
    for (const side of [-1, 1]) {
      if (side * (this.cos - this.sin) <= 0.02) continue;
      const edge = (side * this.width) / 2;
      const back = this.point(-this.length / 2, edge, top);
      const front = this.point(this.length / 2, edge, top);
      // Always left to right on the screen, so that writing is never mirrored.
      const flipped = front.x < back.x;
      this.onPlane(flipped ? front : back, flipped ? back : front, this.length, () =>
        draw((tiles) => (flipped ? tiles : this.length - tiles) * S),
      );
    }
  }

  /** As onSide, for the front (1) or back (-1), if it can be seen. */
  onEnd(end: number, at: number, top: number, draw: () => void): void {
    if (end * (this.cos + this.sin) <= 0.02) return;
    const a = this.point(at, -this.width / 2, top);
    const b = this.point(at, this.width / 2, top);
    this.onPlane(a.x < b.x ? a : b, a.x < b.x ? b : a, this.width, draw);
  }

  private onPlane(from: Point, to: Point, tiles: number, draw: () => void): void {
    const { ctx } = this;
    ctx.save();
    ctx.transform(
      (to.x - from.x) / (tiles * S),
      (to.y - from.y) / (tiles * S),
      0,
      1,
      from.x,
      from.y,
    );
    draw();
    ctx.restore();
  }
}

export function wheel(ctx: Ctx, x: number, y: number, radius = 8.5): void {
  circle(ctx, x, y, radius, '#17191b');
  circle(ctx, x, y, radius * 0.54, '#a9b0b4');
}
