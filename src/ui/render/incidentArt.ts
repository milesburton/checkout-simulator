import type { Store } from '../../sim/Store';
import { CheckoutKind, Incident } from '../../sim/types';
import type { Viewport } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import { project } from '../../utils';
import { onTop, polygon } from '../iso';
import { FONT, ellipse, rect } from '../paint';
import type { Ctx } from '../paint';
import { WALL_HEIGHT } from '../storeArt';
import { sign } from './overlays';
import type { Drawable } from './types';

/** How an incident looks: taped-off freezers, dead self-checkouts, the lights out and a banner. */

const BANNERS: Readonly<Record<Incident, string>> = {
  [Incident.CardOutage]: 'Card payments down: cash only',
  [Incident.CyberAttack]: 'Systems down: no deliveries or app orders',
  [Incident.PowerCut]: 'Power cut: store closed',
  [Incident.FreezerFailure]: 'Freezer failure: frozen aisle closed',
  [Incident.CheckoutFault]: 'Self-checkouts out of order: engineer called',
};

/** Hazard tape across the top of every fixture that is out of order. */
export function tapeParts(ctx: Ctx, store: Store): Drawable[] {
  return store.map.shelves
    .filter((shelf) => shelf.outOfOrder)
    .map(({ x, y }) => ({
      depth: x + y + 1.02,
      draw: () =>
        onTop(ctx, x, y, 24, () => {
          for (let stripe = 0; stripe < 4; stripe++) {
            const colour = stripe % 2 === 0 ? '#f2c230' : '#22262a';
            rect(ctx, 2 + stripe * 7, 12, 7, 7, colour);
          }
        }),
    }));
}

/** Signs over the fixtures that an incident has put out of use. */
export function drawIncidentSigns(ctx: Ctx, store: Store): void {
  const taped = store.map.shelves.filter((shelf) => shelf.outOfOrder);
  if (taped.length > 0) {
    const x = taped.reduce((sum, shelf) => sum + shelf.x, 0) / taped.length;
    const y = taped.reduce((sum, shelf) => sum + shelf.y, 0) / taped.length;
    sign(ctx, 'Out of order', project(x + 0.5, y + 0.5, 44), '#b3261e');
  }
  const dead = store.checkouts.filter(
    (each) => each.kind === CheckoutKind.Self && each.outOfOrder !== null,
  );
  if (dead.length > 0) {
    const { x, y } = dead[Math.floor(dead.length / 2)].spot.machine;
    sign(ctx, dead[0].outOfOrder ?? '', project(x + 0.5, y + 0.5, 96), '#b3261e');
  }
}

/** With the power off, the store is dark but for the emergency lights and the exit signs. */
export function drawPowerCut(ctx: Ctx, store: Store): void {
  if (store.incident?.kind !== Incident.PowerCut) return;
  const { width, height } = store.map;
  polygon(
    ctx,
    [
      project(0, height, 0),
      project(0, height, WALL_HEIGHT),
      project(0, 0, WALL_HEIGHT),
      project(width, 0, WALL_HEIGHT),
      project(width, 0, 0),
      project(width, height, 0),
    ],
    'rgba(6, 10, 26, 0.62)',
  );
  for (let x = 4; x < width; x += 9) {
    for (let y = 6; y < height - 4; y += 9) {
      const { x: px, y: py } = project(x, y);
      ellipse(ctx, px, py, 40, 20, 'rgba(255, 250, 220, 0.12)');
    }
  }
  for (const door of [LAYOUT.entrance, LAYOUT.exit]) {
    const { x, y } = project(door.x + 1, door.y + 0.6, 30);
    rect(ctx, x - 14, y - 6, 28, 12, '#1fa64a', 2);
    ctx.font = `700 9px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('EXIT', x, y + 0.5);
  }
}

/** A banner across the top of the view while an incident is going on. In screen pixels. */
export function drawBanner(ctx: Ctx, store: Store, viewport: Viewport): void {
  const kind = store.incident?.kind;
  if (!kind) return;
  const text = BANNERS[kind];
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width + 32;
  const x = viewport.width / 2;
  // Below the legend that runs along the top of the view.
  rect(ctx, x - width / 2, 58, width, 32, 'rgba(179, 38, 30, 0.92)', 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, 74.5);
}
