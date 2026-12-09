import { project } from '../../utils';
import { turnedBox } from '../iso';
import { circle, ellipse, line, noise, pick } from '../paint';
import type { Ctx } from '../paint';
import type { Floor } from './body';
import { Carrying, GROCERIES } from './look';
import type { Look, Pose } from './look';

/** Things people push or carry in front of them: trolleys, cages, pallets and mops. */

export function drawMop(ctx: Ctx, floor: Floor, { heading, stride }: Pose): void {
  const bucket = floor(0.35, 0.5);
  turnedBox(ctx, bucket, heading, 0.34, 0.28, 1, 9, '#f2c531');
  turnedBox(ctx, bucket, heading, 0.26, 0.2, 10, 0.5, '#7fb3cc');
  const head = floor(0.62, Math.sin(stride) * 0.3);
  const grip = floor(0.26, 0);
  const foot = project(head.x, head.y, 2);
  const top = project(grip.x, grip.y, 26);
  line(ctx, [foot.x, foot.y, top.x, top.y], '#b98d5c', 1.8);
  turnedBox(ctx, head, heading, 0.14, 0.4, 0, 3, '#e8ecee');
}

export function drawPumpTruck(ctx: Ctx, floor: Floor, heading: number, look: Look): void {
  const centre = floor(0.95, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 22, 11, 'rgba(25, 20, 15, 0.24)');
  const handle = floor(0.36, 0);
  const drawHandle = (): void => turnedBox(ctx, handle, heading, 0.12, 0.3, 2, 18, '#e0b02c');
  const facesAway = Math.cos(heading) + Math.sin(heading) < 0;
  if (!facesAway) drawHandle();
  for (const side of [-0.2, 0.2]) {
    turnedBox(ctx, floor(0.95, side), heading, 1.05, 0.16, 2, 2, '#e0b02c');
  }
  const pallet = (z: number): void => turnedBox(ctx, centre, heading, 0.95, 0.8, z, 3, '#b98d5c');
  if (look.carrying === Carrying.FullPallet || look.carrying === Carrying.FrozenPallet) {
    const colours =
      look.carrying === Carrying.FrozenPallet
        ? ['#9fd0e8', '#dcecf4', '#6fb1d4']
        : ['#b98d5c', '#c79c6b', '#d9d4c4'];
    pallet(4);
    for (let layer = 0; layer < 3; layer++) {
      const tint = pick(colours, noise(look.id, layer, 8));
      turnedBox(ctx, centre, heading, 0.86, 0.72, 7 + layer * 9, 8.6, tint);
    }
    // Stretch wrap.
    turnedBox(ctx, centre, heading, 0.9, 0.76, 7, 27, '#e6f0f4', 0.25);
  } else if (look.carrying === Carrying.EmptyPallets) {
    for (let i = 0; i < 4; i++) pallet(4 + i * 4);
  }
  if (facesAway) drawHandle();
}

/** Taller than its contents, with cardboard boxes inside. `items` is what is left to unload. */
export function drawCage(ctx: Ctx, floor: Floor, heading: number, { id, items }: Look): void {
  const centre = floor(0.7, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 16, 8, 'rgba(25, 20, 15, 0.24)');
  turnedBox(ctx, centre, heading, 0.74, 0.6, 3, 2, '#6d777d');
  const layers = Math.ceil(items / 40);
  for (let layer = 0; layer < layers; layer++) {
    const tint = pick(['#b98d5c', '#c79c6b', '#a87c4c'], noise(id, layer, 8));
    turnedBox(ctx, centre, heading, 0.64, 0.5, 5 + layer * 10, 9.5, tint);
  }
  turnedBox(ctx, centre, heading, 0.74, 0.6, 5, 34, '#cfd8dc', 0.2);
  for (const [f, s] of [
    [0.33, -0.3],
    [0.33, 0.3],
    [1.07, -0.3],
    [1.07, 0.3],
  ]) {
    const corner = floor(f, s);
    const foot = project(corner.x, corner.y);
    line(ctx, [foot.x, foot.y, foot.x, foot.y - 39], '#7b868c', 1.3);
  }
}

export function drawTrolley(ctx: Ctx, floor: Floor, heading: number, { id, items }: Look): void {
  const centre = floor(0.66, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 13, 6, 'rgba(25, 20, 15, 0.2)');
  for (const [f, s] of [
    [0.4, -0.17],
    [0.4, 0.17],
    [0.92, -0.17],
    [0.92, 0.17],
  ]) {
    const spot = floor(f, s);
    const top = project(spot.x, spot.y, 10);
    line(ctx, [top.x, top.y, top.x, top.y + 9], '#7b868c', 1);
    circle(ctx, top.x, top.y + 9, 1.4, '#23282b');
  }
  turnedBox(ctx, centre, heading, 0.64, 0.44, 9, 1, '#9aa5ab');
  const visible = Math.min(8, Math.ceil(items / 6));
  const packs = Array.from({ length: visible }, (_, i) => ({
    spot: floor(0.45 + (i % 4) * 0.14, i < 4 ? -0.1 : 0.1),
    colour: pick(GROCERIES, noise(id, i, 5)),
    height: 7 + noise(id, i, 6) * 6,
  })).sort((a, b) => a.spot.x + a.spot.y - b.spot.x - b.spot.y);
  for (const { spot, colour, height } of packs) {
    turnedBox(ctx, spot, heading, 0.13, 0.17, 10, height, colour);
  }
  turnedBox(ctx, centre, heading, 0.64, 0.44, 10, 9, '#dbe3e7', 0.32);
  const corners = [floor(0.34, -0.22), floor(0.98, -0.22), floor(0.98, 0.22), floor(0.34, 0.22)];
  const rim = corners.flatMap((corner) => {
    const point = project(corner.x, corner.y, 19);
    return [point.x, point.y];
  });
  line(ctx, [...rim, rim[0], rim[1]], '#7b868c', 1.2);
  const left = floor(0.31, -0.2);
  const right = floor(0.31, 0.2);
  const a = project(left.x, left.y, 20.5);
  const b = project(right.x, right.y, 20.5);
  line(ctx, [a.x, a.y, b.x, b.y], '#2f7a4a', 2);
}

/** A basket or a carrier bag in the right hand. */
export function drawHandheld(ctx: Ctx, floor: Floor, heading: number, look: Look): void {
  const centre = floor(0.06, 0.34);
  const grip = project(centre.x, centre.y, 17.5);
  if (look.carrying === Carrying.Bag) {
    line(ctx, [grip.x - 2, grip.y + 5, grip.x, grip.y, grip.x + 2, grip.y + 5], '#8f7f58', 1);
    turnedBox(ctx, centre, heading, 0.28, 0.16, 4, 9, '#e6dabb');
    return;
  }
  turnedBox(ctx, centre, heading, 0.38, 0.25, 7, 5, '#48545b');
  for (let i = 0; i < Math.min(3, look.items); i++) {
    const spot = floor(-0.05 + i * 0.11, 0.34);
    turnedBox(ctx, spot, heading, 0.1, 0.16, 12, 2.5, pick(GROCERIES, noise(look.id, i, 5)));
  }
  line(ctx, [grip.x - 4, grip.y + 6, grip.x, grip.y, grip.x + 4, grip.y + 6], '#20262a', 1.1);
}
