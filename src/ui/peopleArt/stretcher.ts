import type { Point } from '../../sim/types';
import { project } from '../../utils';
import { turnedBox } from '../iso';
import { circle, ellipse, line, noise, pick } from '../paint';
import type { Ctx } from '../paint';
import { HAIR, SKIN, TROUSERS } from './look';
import type { Look } from './look';

/** Somebody who has been taken ill: lying on the floor, or on a wheeled stretcher under a blanket. */
export function drawPatient(
  ctx: Ctx,
  { x, y, heading }: Point & { heading: number },
  look: Look,
  onStretcher: boolean,
): void {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const floor = (forward: number, side: number): Point => ({
    x: x + cos * forward - sin * side,
    y: y + sin * forward + cos * side,
  });
  const shadow = project(x, y);
  ellipse(ctx, shadow.x + 2, shadow.y + 1, 22, 10, 'rgba(25, 20, 15, 0.26)');
  if (onStretcher) {
    for (const forward of [-0.62, 0.62]) {
      for (const side of [-0.2, 0.2]) {
        const spot = floor(forward, side);
        const top = project(spot.x, spot.y, 11);
        const bottom = project(spot.x, spot.y, 1.6);
        line(ctx, [top.x, top.y, bottom.x, bottom.y], '#5a6066', 1.6);
        circle(ctx, bottom.x, bottom.y, 1.7, '#17191b');
      }
    }
    turnedBox(ctx, floor(0, 0), heading, 1.6, 0.54, 10, 2, '#e3b52b');
    turnedBox(ctx, floor(0, 0), heading, 1.5, 0.48, 12, 2, '#eef0f1');
  }
  const base = onStretcher ? 14 : 0.5;
  const skin = pick(SKIN, noise(look.id, 1));
  const legs = onStretcher ? '#b8342a' : pick(TROUSERS, noise(look.id, 2));
  // Drawn from whichever end is further from the viewer.
  const parts = [
    { at: -0.38, draw: () => turnedBox(ctx, floor(-0.38, 0), heading, 0.72, 0.3, base, 3, legs) },
    {
      at: 0.2,
      draw: () => {
        turnedBox(ctx, floor(0.2, 0), heading, 0.46, 0.38, base, 4.5, look.top);
        // A blanket over everything but the head and shoulders.
        if (onStretcher) turnedBox(ctx, floor(-0.1, 0), heading, 0.9, 0.44, base, 5, '#c0392b');
      },
    },
    {
      at: 0.6,
      draw: () => {
        const head = floor(0.6, 0);
        const middle = project(head.x, head.y, base + 3.5);
        circle(ctx, middle.x, middle.y, 4.2, look.headwear ?? pick(HAIR, noise(look.id, 3)));
        circle(ctx, middle.x, middle.y - 1.2, 3.4, skin);
      },
    },
  ];
  const towards = cos + sin;
  parts.sort((a, b) => (a.at - b.at) * towards).forEach((part) => part.draw());
}
