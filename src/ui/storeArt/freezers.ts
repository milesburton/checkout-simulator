import { TILE_SIZE as S } from '../../data';
import { Category } from '../../sim/types';
import type { Tile } from '../../tileMap';
import type { Point } from '../../sim/types';
import { project } from '../../utils';
import { box, onFront, onSide, onTop, polygon } from '../iso';
import { line, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import { PACKS } from './packs';
import type { InStock } from './packs';

/** Chest and upright freezers. */

/** Chest freezer, open at the top: you look down past the rim at the packs inside. */
export function drawChestFreezer(ctx: Ctx, tile: Tile, isEnd: boolean, inStock: InStock): void {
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
export function drawUprightFreezer(ctx: Ctx, { x, y }: Tile, inStock: InStock): void {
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
