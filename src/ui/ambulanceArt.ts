import { TILE_SIZE as S } from '../data';
import { VEHICLE_LENGTH } from '../sim/CarPark';
import { VehicleKind } from '../sim/types';
import { FONT, circle, rect } from './paint';
import type { Ctx } from './paint';
import { Body, wheel } from './vehicleBody';

/** A UK-style ambulance: a yellow box van with green and yellow Battenburg checks, and blue lights. */

const YELLOW = '#f3d52f';
const GREEN = '#178a43';
/** Tiles of bonnet in front of the box. */
const BONNET = 0.8;
const TOP = 52;

/** Draws an ambulance centred on the origin. The blue lights flash while it is on a call. */
export function drawAmbulance(ctx: Ctx, heading: number, flashing: boolean, time: number): void {
  const body = new Body(ctx, heading, VEHICLE_LENGTH[VehicleKind.Ambulance], 1.9);
  const { length, width } = body;
  const front = length / 2;
  const towardsViewer = Math.cos(heading) + Math.sin(heading) > 0;
  body.shadow();
  body.box(-front, front - 0.1, width - 0.4, 3, 5, '#25292c');
  const drawBox = (): void => {
    body.box(-front, front - BONNET, width, 6, TOP - 6, YELLOW);
    body.onSide(TOP, (forward) => {
      const a = Math.min(forward(BONNET), forward(length));
      const span = (length - BONNET) * S;
      const cab = Math.min(forward(BONNET + 0.05), forward(BONNET + 0.95));
      rect(ctx, cab, 7, 0.9 * S, 14, '#22303a', 2);
      battenburg(ctx, a, 26, span);
      rect(ctx, a, 4, span, 1.5, GREEN);
    });
    body.onEnd(-1, -front, TOP, () => {
      rect(ctx, 3, 6, width * S - 6, 18, '#d9c02a');
      rect(ctx, (width * S) / 2 - 0.8, 6, 1.6, 40, '#8f7d1d');
      battenburg(ctx, 0, 26, width * S);
      for (const x of [3, width * S - 9]) rect(ctx, x, 30, 6, 10, '#b3261e', 1);
    });
    body.onEnd(1, front - BONNET, TOP, () => {
      rect(ctx, 0, 2, width * S, 8, GREEN);
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 7px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('AMBULANCE', (width * S) / 2, 6.5);
      rect(ctx, 4, 12, width * S - 8, 16, '#2f414c', 2);
    });
    // Light bars at both ends of the roof.
    for (const at of [front - BONNET - 0.25, -front + 0.2]) {
      body.box(at - 0.12, at + 0.12, width - 0.5, TOP, 3, '#2a62d8');
    }
  };
  const drawBonnet = (): void => {
    body.box(front - BONNET, front, width - 0.1, 6, 18, YELLOW);
    body.onSide(24, (forward) => {
      const a = Math.min(forward(0), forward(BONNET));
      battenburg(ctx, a, 2, BONNET * S);
    });
    body.onEnd(1, front, 24, () => {
      rect(ctx, width * S * 0.3, 4, width * S * 0.4, 7, '#2b3136', 1.5);
      for (const x of [3, width * S - 14]) rect(ctx, x, 4, 11, 5, '#f8f4da', 1.5);
      for (const x of [3, width * S - 9]) rect(ctx, x, 11, 6, 3, '#2a62d8', 1);
    });
  };
  if (towardsViewer) {
    drawBox();
    drawBonnet();
  } else {
    drawBonnet();
    drawBox();
  }
  body.onSide(20, (forward) => {
    for (const along of [0.95, length - 0.95]) wheel(ctx, forward(along), 11.5);
  });
  if (flashing) {
    const lit = Math.floor(time * 5) % 2 === 0 ? -1 : 1;
    for (const at of [front - BONNET - 0.25, -front + 0.2]) {
      const lamp = body.point(at, lit * 0.6, TOP + 3);
      circle(ctx, lamp.x, lamp.y, 13, 'rgba(50, 120, 255, 0.28)');
      circle(ctx, lamp.x, lamp.y, 6, 'rgba(90, 160, 255, 0.65)');
      circle(ctx, lamp.x, lamp.y, 2.6, '#e6f1ff');
    }
  }
}

/** Two rows of green and yellow blocks, `span` pixels long from `x`, with their top at `y`. */
function battenburg(ctx: Ctx, x: number, y: number, span: number): void {
  const block = 9;
  const count = Math.ceil(span / block);
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < count; i++) {
      const colour = (i + row) % 2 === 0 ? GREEN : YELLOW;
      rect(ctx, x + i * block, y + row * 7, Math.min(block, span - i * block), 7, colour);
    }
  }
}
