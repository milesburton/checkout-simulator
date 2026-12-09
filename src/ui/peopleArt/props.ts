import type { Point } from '../../sim/types';
import { project } from '../../utils';
import { turnedBox } from '../iso';
import { circle, ellipse, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import type { Floor } from './body';
import { drawTrolley } from './carried';
import { Carrying, GROCERIES } from './look';
import type { Look } from './look';

/** Things on the floor and over heads: wet-floor signs, left-behind shopping, bagged orders and moods. */

/** Folding yellow sign beside a spill or somebody cleaning, and the wet patch itself. */
export function drawWetFloor(ctx: Ctx, { x, y }: Point, spilt: boolean): void {
  const middle = project(x, y);
  const size = spilt ? 1 : 0.8;
  const colour = spilt ? 'rgba(150, 95, 50, 0.5)' : 'rgba(120, 175, 205, 0.3)';
  ellipse(ctx, middle.x, middle.y, 22 * size, 10 * size, colour);
  ellipse(ctx, middle.x + 13 * size, middle.y + 5, 9 * size, 4 * size, colour);
}

export function drawWetFloorSign(ctx: Ctx, { x, y }: Point): void {
  const foot = project(x, y);
  ctx.fillStyle = '#f2c531';
  ctx.beginPath();
  ctx.moveTo(foot.x - 6, foot.y);
  ctx.lineTo(foot.x - 2.5, foot.y - 19);
  ctx.lineTo(foot.x + 2.5, foot.y - 19);
  ctx.lineTo(foot.x + 6, foot.y);
  ctx.fill();
  rect(ctx, foot.x - 1, foot.y - 14, 2, 6, '#26292b');
  rect(ctx, foot.x - 1, foot.y - 6.5, 2, 2, '#26292b');
}

/** A basket or trolley somebody left on the floor when they walked out. */
export function drawLeftBehind(
  ctx: Ctx,
  { x, y }: Point,
  { id, items, trolley }: { id: number; items: number; trolley: boolean },
): void {
  const heading = noise(id, 41) * Math.PI * 2;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const back = trolley ? 0.66 : 0;
  const floor: Floor = (forward, side) => ({
    x: x + cos * (forward - back) - sin * side,
    y: y + sin * (forward - back) + cos * side,
  });
  const look: Look = { id, top: '', carrying: Carrying.Nothing, items };
  if (trolley) {
    drawTrolley(ctx, floor, heading, look);
    return;
  }
  const centre = floor(0, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 7, 3.5, 'rgba(25, 20, 15, 0.22)');
  turnedBox(ctx, centre, heading, 0.42, 0.28, 0, 6, '#48545b');
  for (let i = 0; i < Math.min(3, items); i++) {
    const spot = floor(-0.12 + i * 0.12, 0);
    turnedBox(ctx, spot, heading, 0.1, 0.16, 6, 3, pick(GROCERIES, noise(id, i, 5)));
  }
}

/** A packed app order on the collection counter, with its label. */
export function drawOrderBag(ctx: Ctx, centre: Point, id: number): void {
  const heading = (noise(id, 17) - 0.5) * 0.6;
  turnedBox(ctx, centre, heading, 0.26, 0.2, 17, 11 + noise(id, 3) * 3, '#c99a62');
  turnedBox(ctx, centre, heading, 0.12, 0.21, 22, 4, '#ffffff');
}

const MOODS = ['#d64534', '#e8873a', '#e8c23a', '#8fbf45', '#3fa34d'];

/** A small face over somebody's head: red and frowning to green and smiling, for 0 to 100. */
export function drawMoodFace(ctx: Ctx, { x, y }: Point, mood: number): void {
  const colour = MOODS[Math.min(MOODS.length - 1, Math.floor((mood / 100) * MOODS.length))];
  circle(ctx, x, y, 3.6, 'rgba(20, 20, 20, 0.55)');
  circle(ctx, x, y, 3, colour);
  circle(ctx, x - 1.1, y - 0.7, 0.45, '#1d1712');
  circle(ctx, x + 1.1, y - 0.7, 0.45, '#1d1712');
  // Corners of the mouth go up when happy and down when not.
  const bend = ((mood - 50) / 50) * 1.2;
  ctx.strokeStyle = '#1d1712';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x - 1.4, y + 1.2 - bend * 0.5);
  ctx.quadraticCurveTo(x, y + 1.2 + bend, x + 1.4, y + 1.2 - bend * 0.5);
  ctx.stroke();
}
