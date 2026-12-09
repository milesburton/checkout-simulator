import { TILE_SIZE as S } from '../../data';
import { TileType } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import type { Tile, TileMap } from '../../tileMap';
import { project } from '../../utils';
import { box, onFront, onSide, onTop } from '../iso';
import { line, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';

/** Manned and self-service checkouts, and the railings and kiosk beside them. */

/** Height of the belt, which the renderer needs for putting shopping on it. */
export const COUNTER_HEIGHT = 14;
/** Where the status lamps are, above the middle of the machine. */
export const LAMP_HEIGHT = { self: 41, manned: 46 } as const;

/** Three tiles: the loading belt at the far end, the scanner, then bagging at the near end. */
export function drawMannedCheckout(ctx: Ctx, { y }: Tile): void {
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

export function drawSelfCheckout(ctx: Ctx, { y }: Tile): void {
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

export function drawBaggingScale(ctx: Ctx, { x, y }: Tile): void {
  box(ctx, 0.02, 0.22, 0, 0.72, 0.56, 12, '#7f898e');
  box(ctx, 0.02, 0.22, 12, 0.72, 0.56, 1.5, '#d5dcdf');
  box(ctx, 0.2, 0.32, 13.5, 0.34, 0.3, 9, noise(x, y) > 0.5 ? '#e6d9ba' : '#c9d8cb');
}

export function drawRailing(ctx: Ctx, map: TileMap, { x, y }: Tile): void {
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

export function drawKiosk(ctx: Ctx, map: TileMap, { x, y }: Tile): void {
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
