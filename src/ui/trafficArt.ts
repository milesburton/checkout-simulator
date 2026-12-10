import { TILE_SIZE as S } from '../data';
import { CAR_PARK } from '../sim/CarPark';
import { box, onFront } from './iso';
import { FONT, rect } from './paint';
import type { Ctx } from './paint';

/** Keeping the road clear: the 'Car park full' sign, and cones across the way in to the forecourt. */

const F = CAR_PARK.forecourt;
const { road } = CAR_PARK;
/** Beside the forecourt's way in, facing the road. */
const FORECOURT_BOARD = { x: F.entryX - 3.6, y: road.top - 0.6 };

interface Part {
  x: number;
  y: number;
  depth: number;
  draw: (ctx: Ctx) => void;
}

/** The sign at the turning into the car park, lit red when there is no room. */
export function fullSignPart(full: boolean): Part {
  const { x, y } = CAR_PARK.fullSign;
  return { x, y, depth: x + y, draw: (ctx) => drawFullSign(ctx, x, y, full) };
}

/** Cones across the forecourt's way in, and a board saying why. */
export function forecourtClosedParts(): Part[] {
  const parts: Part[] = [];
  const y = road.top - 0.5;
  for (let i = 0; i < 4; i++) {
    const x = F.entryX - 1.8 + i * 1.2;
    parts.push({ x, y, depth: x + y, draw: (ctx) => drawCone(ctx, x, y) });
  }
  const { x: bx, y: by } = FORECOURT_BOARD;
  parts.push({ x: bx, y: by, depth: bx + by, draw: (ctx) => drawBoard(ctx, bx, by) });
  return parts;
}

function drawFullSign(ctx: Ctx, x: number, y: number, full: boolean): void {
  box(ctx, x - 0.1, y - 0.1, 0, 0.2, 0.2, 34, '#6c757b');
  box(ctx, x - 1.1, y - 0.15, 34, 2.2, 0.3, 48, '#1d3f8f');
  onFront(ctx, x - 1.1, y + 0.15, 80, () => {
    const width = 2.2 * S;
    rect(ctx, 3, 2, width - 6, 42, '#0f1622', 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 9px ${FONT}`;
    ctx.fillText('P  CAR PARK', width / 2, 11);
    ctx.fillStyle = full ? '#ff4a3d' : '#58e07a';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText(full ? 'FULL' : 'SPACES', width / 2, 30);
  });
}

function drawCone(ctx: Ctx, x: number, y: number): void {
  box(ctx, x - 0.25, y - 0.25, 0, 0.5, 0.5, 2, '#262626');
  box(ctx, x - 0.15, y - 0.15, 2, 0.3, 0.3, 6, '#ff6a14');
  box(ctx, x - 0.13, y - 0.13, 8, 0.26, 0.26, 3, '#f4f4f0');
  box(ctx, x - 0.1, y - 0.1, 11, 0.2, 0.2, 5, '#ff6a14');
}

function drawBoard(ctx: Ctx, x: number, y: number): void {
  for (const leg of [x - 1, x + 0.9]) box(ctx, leg, y - 0.05, 0, 0.1, 0.1, 14, '#5a5f63');
  box(ctx, x - 1.2, y - 0.1, 14, 2.4, 0.2, 26, '#f2c81b');
  onFront(ctx, x - 1.2, y + 0.1, 40, () => {
    const width = 2.4 * S;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1a1a1a';
    ctx.font = `800 9px ${FONT}`;
    ctx.fillText('FORECOURT', width / 2, 8);
    ctx.fillText('FULL', width / 2, 19);
  });
}
