import { FUEL, TILE_SIZE as S } from '../data';
import { CAR_PARK } from '../sim/CarPark';
import { project } from '../utils';
import { box, onFront, polygon, shade } from './iso';
import { FONT, rect } from './paint';
import type { Ctx } from './paint';

const F = CAR_PARK.forecourt;
const { road } = CAR_PARK;
const CANOPY = {
  left: F.pumpXs[1] - 4.5,
  right: F.pumpXs[0] + 3.5,
  top: F.pumpLanes[0] - 1.6,
  bottom: F.pumpLanes[3] + 1.6,
};
const CANOPY_HEIGHT = 62;
const BRAND = '#0f6b3c';
const SIGN = { x: F.exitX + 3.2, y: road.top - 1.2 };

/** What the forecourt is showing. */
export interface ForecourtSigns {
  dry: boolean;
  limit: boolean;
}

/** Concrete, kerbs and markings, in flat floor units. Drawn with the rest of the tarmac. */
export function drawForecourtGround(ctx: Ctx): void {
  const area = (x0: number, y0: number, x1: number, y1: number, colour: string): void =>
    rect(ctx, x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S, colour);
  area(F.left - 0.3, F.top - 0.3, F.right + 0.3, road.top, '#cfcabd');
  area(F.left, F.top, F.right, road.top, '#b9b7b0');
  // Joints between the slabs.
  for (let x = F.left + 4; x < F.right; x += 4) area(x, F.top, x + 0.04, road.top, '#a5a39c');
  for (let y = F.top + 4; y < road.top; y += 4) area(F.left, y, F.right, y + 0.04, '#a5a39c');
  // Ways in and out, through the kerb.
  for (const x of [F.entryX, F.exitX]) area(x - 2.2, road.top - 1.4, x + 2.2, road.top, '#8f8d87');
  ctx.fillStyle = '#f2f0e8';
  for (const [x, text] of [
    [F.entryX, 'IN'],
    [F.exitX, 'OUT'],
  ] as const) {
    ctx.font = `800 44px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x * S, (road.top - 2.6) * S);
  }
  // Fuel spills under the pumps.
  for (const lane of F.pumpLanes) {
    for (const x of F.pumpXs)
      area(x - 1.6, lane - 0.5, x + 0.4, lane + 0.5, 'rgba(60, 55, 70, 0.12)');
  }
}

/** Tall things on the forecourt, each with its own drawing depth. */
export function forecourtFixtures(
  signs: ForecourtSigns,
): { x: number; y: number; depth: number; draw: (ctx: Ctx) => void }[] {
  const parts: { x: number; y: number; depth: number; draw: (ctx: Ctx) => void }[] = [];
  const kiosk = F.kiosk;
  parts.push({
    x: kiosk.right,
    y: kiosk.bottom,
    depth: kiosk.right + kiosk.bottom - 0.5,
    draw: (ctx) => drawKiosk(ctx),
  });
  for (const islandY of F.islands) {
    const x0 = CANOPY.left + 1.5;
    const x1 = CANOPY.right - 1.5;
    parts.push({
      x: x1,
      y: islandY,
      depth: x0 + islandY + 0.4,
      draw: (ctx) => box(ctx, x0, islandY - 0.45, 0, x1 - x0, 0.9, 3, '#d9d6cc'),
    });
    for (const x of F.pumpXs) {
      parts.push({
        x,
        y: islandY,
        depth: x - 0.6 + islandY + 0.3,
        draw: (ctx) => drawPump(ctx, x - 0.95, islandY - 0.3, signs.dry),
      });
    }
  }
  // Above everything on the forecourt, so drawn last of it, and see-through enough to show the cars.
  parts.push({
    x: CANOPY.right,
    y: CANOPY.bottom,
    depth: CANOPY.right + CANOPY.bottom + 0.5,
    draw: (ctx) => drawCanopy(ctx),
  });
  parts.push({
    ...SIGN,
    depth: SIGN.x + SIGN.y,
    draw: (ctx) => drawPriceSign(ctx, signs),
  });
  return parts;
}

function drawKiosk(ctx: Ctx): void {
  const { left, right, top, bottom } = F.kiosk;
  box(ctx, left, top, 0, right - left, bottom - top, 40, '#e9e5da');
  box(ctx, left - 0.2, top - 0.2, 40, right - left + 0.4, bottom - top + 0.4, 6, BRAND);
  onFront(ctx, left, bottom, 34, () => {
    const width = (right - left) * S;
    rect(ctx, 6, 0, width - 12, 26, '#9fc3d1');
    rect(ctx, width - 46, 2, 24, 32, '#5d8796');
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAY HERE', width / 2, -3);
  });
}

function drawPump(ctx: Ctx, x: number, y: number, dry: boolean): void {
  box(ctx, x, y, 3, 0.7, 0.6, 30, '#f4f4f0');
  box(ctx, x - 0.04, y - 0.04, 33, 0.78, 0.68, 4, BRAND);
  onFront(ctx, x, y + 0.6, 28, () => {
    rect(ctx, 3, 0, 16, 9, dry ? '#3a1d1d' : '#1d2b24', 1);
    rect(ctx, 5, 2, 12, 5, dry ? '#e0382d' : '#7fe39a');
    rect(ctx, 4, 14, 6, 8, '#1f2326', 1);
    rect(ctx, 12, 14, 6, 8, '#1f8a3e', 1);
  });
}

function drawCanopy(ctx: Ctx): void {
  const { left, right, top, bottom } = CANOPY;
  // Pillars at the ends of the islands.
  for (const y of F.islands) {
    for (const x of [left + 1.8, right - 1.8])
      box(ctx, x - 0.2, y - 0.2, 3, 0.4, 0.4, CANOPY_HEIGHT - 3, '#c9ccce');
  }
  const corners = [
    project(left, top, CANOPY_HEIGHT),
    project(right, top, CANOPY_HEIGHT),
    project(right, bottom, CANOPY_HEIGHT),
    project(left, bottom, CANOPY_HEIGHT),
  ];
  const band = 8;
  const at = (x: number, y: number, z: number) => project(x, y, z);
  // The underside, then the edge all round, then a pale roof the cars still show through.
  ctx.globalAlpha = 0.5;
  polygon(
    ctx,
    [
      at(left, top, CANOPY_HEIGHT),
      at(left, bottom, CANOPY_HEIGHT),
      at(left, bottom, CANOPY_HEIGHT + band),
      at(left, top, CANOPY_HEIGHT + band),
    ],
    shade(BRAND, 0.6),
  );
  polygon(
    ctx,
    [
      at(left, top, CANOPY_HEIGHT),
      at(right, top, CANOPY_HEIGHT),
      at(right, top, CANOPY_HEIGHT + band),
      at(left, top, CANOPY_HEIGHT + band),
    ],
    shade(BRAND, 0.6),
  );
  ctx.globalAlpha = 0.55;
  polygon(
    ctx,
    corners.map(({ x, y }) => ({ x, y: y - band })),
    '#eef1f1',
  );
  ctx.globalAlpha = 1;
  polygon(
    ctx,
    [
      at(left, bottom, CANOPY_HEIGHT + band),
      at(right, bottom, CANOPY_HEIGHT + band),
      at(right, bottom, CANOPY_HEIGHT),
      at(left, bottom, CANOPY_HEIGHT),
    ],
    BRAND,
  );
  polygon(
    ctx,
    [
      at(right, bottom, CANOPY_HEIGHT + band),
      at(right, top, CANOPY_HEIGHT + band),
      at(right, top, CANOPY_HEIGHT),
      at(right, bottom, CANOPY_HEIGHT),
    ],
    shade(BRAND, 0.75),
  );
  onFront(ctx, left, bottom, CANOPY_HEIGHT + band, () => {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 6px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CHECKOUT SIMULATOR PETROL', ((right - left) * S) / 2, band / 2);
  });
}

function drawPriceSign(ctx: Ctx, { dry, limit }: ForecourtSigns): void {
  const { x, y } = SIGN;
  box(ctx, x - 0.15, y - 0.15, 0, 0.3, 0.3, 30, '#6c757b');
  box(ctx, x - 1.3, y - 0.2, 30, 2.6, 0.4, 70, BRAND);
  onFront(ctx, x - 1.3, y + 0.2, 98, () => {
    const width = 2.6 * S;
    rect(ctx, 4, 2, width - 8, 62, '#102018', 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (dry) {
      ctx.fillStyle = '#ff5a4a';
      ctx.font = `800 14px ${FONT}`;
      ctx.fillText('SORRY', width / 2, 18);
      ctx.fillText('NO FUEL', width / 2, 36);
      return;
    }
    const pence = (FUEL.pricePerLitre * 100).toFixed(1);
    ctx.fillStyle = '#ffd24a';
    ctx.font = `800 9px ${FONT}`;
    ctx.fillText('UNLEADED', width / 2, 11);
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(pence, width / 2, 27);
    if (limit) {
      ctx.fillStyle = '#ff8c4a';
      ctx.font = `800 9px ${FONT}`;
      ctx.fillText('£30 LIMIT', width / 2, 47);
    } else {
      ctx.fillStyle = '#9fd9b2';
      ctx.font = `700 8px ${FONT}`;
      ctx.fillText('OPEN 24 HRS', width / 2, 47);
    }
  });
}
