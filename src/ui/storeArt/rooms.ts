import { TILE_SIZE as S } from '../../data';
import { TileType } from '../../sim/types';
import type { Tile, TileMap } from '../../tileMap';
import { project } from '../../utils';
import { box, onFront, onSide, onTop } from '../iso';
import { circle, line, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';

/** The receipt barrier, the stockroom, the staff restaurant and the collection counter. */

/** The flap between the posts moves, so the renderer draws it. */
export const GATE_HEIGHT = 18;

export function drawGatePosts(ctx: Ctx): void {
  for (const y of [0.02, 0.8]) {
    box(ctx, 0.15, y, 0, 0.7, 0.18, GATE_HEIGHT, '#b9c2c7');
    box(ctx, 0.15, y, GATE_HEIGHT, 0.7, 0.18, 1.5, '#2f7fd6');
  }
  // The reader, with its scanning window.
  box(ctx, 0.2, 0.82, GATE_HEIGHT + 1.5, 0.22, 0.14, 6, '#20272c');
}

export function drawStockRack(ctx: Ctx, { x, y }: Tile, level: number): void {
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

export function drawTable(ctx: Ctx, { x, y }: Tile): void {
  box(ctx, 0.43, 0.43, 0, 0.14, 0.14, 13, '#7d878c');
  box(ctx, 0.06, 0.06, 13, 0.88, 0.88, 2, '#d2a873');
  onTop(ctx, 0, 0, 15, () => {
    circle(ctx, 9, 16, 5.5, '#f4f4f0');
    circle(ctx, 9, 16, 3.4, noise(x, y) > 0.5 ? '#c9803a' : '#79a65a');
    circle(ctx, 23, 13, 5.5, '#f4f4f0');
  });
  box(ctx, 0.62, 0.62, 15, 0.12, 0.12, 4, '#b3402f');
}

export function drawServingCounter(ctx: Ctx, { x }: Tile): void {
  box(ctx, 0, 0, 0, 1, 0.8, 17, '#b9c2c7');
  onTop(ctx, 0, 0, 17, () => {
    const dish = pick(['#c9803a', '#8fae4a', '#d9b24a', '#b3402f'], noise(x, 5));
    rect(ctx, 3, 5, 26, 15, '#7d888e', 1);
    rect(ctx, 5, 7, 22, 11, dish, 1);
  });
  onFront(ctx, 0, 0.8, 17, () => rect(ctx, 0, 4, S, 6, '#3f7fb5'));
}

/** The counter where couriers collect orders. The bags waiting on it are drawn as they are packed. */
export function drawCollectionPoint(ctx: Ctx): void {
  box(ctx, 0.2, 0, 0, 0.6, 1, 17, '#e9ecec');
  onSide(ctx, 0.8, 1, 17, () => rect(ctx, 0, 3, S, 8, '#12b5ad'));
}

/** Walk-in freezer, cut away at the top and front so that its contents show. */
export function drawColdStore(ctx: Ctx, map: TileMap, { x, y }: Tile, level: number): void {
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
