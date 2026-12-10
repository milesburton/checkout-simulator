import type { Checkout } from '../../sim/Checkout';
import { OrderState } from '../../sim/Orders';
import type { Store } from '../../sim/Store';
import { CheckoutKind, CheckoutPhase } from '../../sim/types';
import type { Point } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import { project } from '../../utils';
import { box, onFront, polygon } from '../iso';
import { circle, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import { GROCERIES, drawOrderBag } from '../peopleArt';
import { COUNTER_HEIGHT, GATE_HEIGHT, LAMP_HEIGHT } from '../storeArt';
import type { Drawable } from './types';

/** Moving parts of the fixtures: checkout lamps and belts, the receipt gate, and bagged orders. */

/** Cashiers, shopping on the belt, screens and status lamps. */
export function checkoutParts(ctx: Ctx, checkout: Checkout): Drawable[] {
  const { machine } = checkout.spot;
  const { x, y } = machine;
  const depth = x + y + 1;
  const locked = checkout.phase === CheckoutPhase.Help;
  const dead = checkout.outOfOrder !== null;
  const open = checkout.accepting && !dead;
  const light = locked || !open ? '#ff3b30' : checkout.current ? '#ffc83d' : '#7be07b';
  const lamp = (at: Point): void => {
    if (locked) circle(ctx, at.x, at.y, 9, 'rgba(255, 59, 48, 0.35)');
    circle(ctx, at.x, at.y, 4.4, '#20262a');
    circle(ctx, at.x, at.y, 3.2, light);
  };

  if (checkout.kind === CheckoutKind.Self) {
    const facesViewer = checkout.spot.stand.y > y;
    const drawScreen = (): void => {
      if (facesViewer) {
        onFront(ctx, x + 0.2, y + 0.34, 33.6, () => {
          rect(ctx, 1.4, 1.6, 16.4, 13, locked ? '#d8392f' : dead ? '#4b5359' : '#3d8fe0', 1);
          if (dead) return;
          rect(ctx, 3, 4, 8, 1.6, 'rgba(255, 255, 255, 0.9)');
          rect(ctx, 3, 7.4, 5, 1.6, 'rgba(255, 255, 255, 0.65)');
          rect(ctx, 12.5, 4, 3.8, 7.5, locked ? '#ffd9d4' : '#8fe0a0', 0.8);
        });
      }
      lamp(project(x + 0.5, y + (facesViewer ? 0.29 : 0.71), LAMP_HEIGHT.self));
    };
    return [{ depth: depth + 0.01, draw: drawScreen }];
  }

  const customer = checkout.current;
  const items = customer?.hasArrived ? Math.min(10, customer.itemsLeft) : 0;
  const drawBelt = (): void => {
    // Far items first. The queue of shopping moves towards the scanner as it empties.
    for (let i = items - 1; i >= 0; i--) {
      const colour = pick(GROCERIES, noise(customer?.id ?? 0, i, 5));
      const along = y + 0.22 - Math.floor(i / 2) * 0.24;
      box(
        ctx,
        x + 0.74 - (i % 2) * 0.2,
        along,
        COUNTER_HEIGHT,
        0.15,
        0.17,
        4 + (i % 3) * 2,
        colour,
      );
    }
  };
  return [
    {
      depth: depth + 0.01,
      draw: () => {
        drawBelt();
        // A sign across the belt of a closed lane.
        if (!open) box(ctx, x + 0.45, y - 0.62, COUNTER_HEIGHT, 0.5, 0.06, 8, '#c9382f');
      },
    },
    { depth: x + y + 0.01, draw: () => lamp(project(x + 0.5, y - 0.88, LAMP_HEIGHT.manned)) },
  ];
}

/** Bagged orders along the collection counter, oldest nearest the door. */
export function orderBagParts(ctx: Ctx, store: Store): Drawable[] {
  const { counter } = LAYOUT.collection;
  const ready = store.orders.filter((order) => order.state === OrderState.Ready);
  const spaces = (counter.to - counter.from + 1) * 3;
  return ready.slice(0, spaces).map((order, i) => {
    const spot = { x: counter.x + 0.5, y: counter.to + 0.8 - i / 3 };
    return { depth: spot.x + spot.y + 0.3, draw: () => drawOrderBag(ctx, spot, order.id) };
  });
}

/** The glass flap of the receipt barrier, which swings away while somebody walks through. */
export function gatePart(ctx: Ctx, { gate, map, customers }: Store): Drawable[] {
  if (!gate) return [];
  const x = map.gateQueue[0].x + 1;
  const { y } = map.gateQueue[0];
  const passing = customers.some(
    ({ position }) => Math.abs(position.x - x) < 0.9 && Math.abs(position.y - y) < 0.5,
  );
  const colour = passing ? '#7be07b' : gate.isScanning ? '#ffc83d' : '#ff3b30';
  const draw = (): void => {
    if (!passing) {
      polygon(
        ctx,
        [
          project(x + 0.5, y + 0.8, GATE_HEIGHT - 2),
          project(x + 0.5, y + 0.2, GATE_HEIGHT - 2),
          project(x + 0.5, y + 0.2, 4),
          project(x + 0.5, y + 0.8, 4),
        ],
        'rgba(235, 90, 70, 0.55)',
      );
    }
    const lamp = project(x + 0.7, y + 0.89, GATE_HEIGHT + 4);
    circle(ctx, lamp.x, lamp.y, 3.4, '#20262a');
    circle(ctx, lamp.x, lamp.y, 2.4, colour);
  };
  return [{ depth: x + y + 1.01, draw }];
}
