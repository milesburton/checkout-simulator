import { TILE_SIZE as S } from '../../data';
import { project } from '../../utils';
import { box, onFront, onSide, onTop } from '../iso';
import { circle, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import type { InStock } from './packs';

/** Crates of fruit and vegetables. */

const FRUIT: readonly (readonly [string, string])[] = [
  ['#c8322b', '#f08a78'], // apples
  ['#ee8a1d', '#ffc676'], // oranges
  ['#7fb23a', '#c4e27f'], // limes
  ['#8e1f2d', '#d66a72'], // plums
  ['#d9c83a', '#fbf2a0'], // lemons
  ['#b98a54', '#ddb98a'], // potatoes
  ['#d6402e', '#ff9c84'], // tomatoes
];

export function drawProduce(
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
