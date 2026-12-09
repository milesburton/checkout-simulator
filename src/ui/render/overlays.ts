import { MAP_HEIGHT, SHOP_WIDTH, STOCK, TILE_SIZE } from '../../data';
import type { Guardian } from '../../sim/Guardian';
import type { Store } from '../../sim/Store';
import { courierThought, grievance, thoughtFor } from '../../sim/thoughts';
import type { Thought } from '../../sim/thoughts';
import { Category, CheckoutKind, GuardianState } from '../../sim/types';
import type { Point } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import type { Tile, TileMap } from '../../tileMap';
import { project } from '../../utils';
import { onFront, onSide } from '../iso';
import { FONT, circle, ellipse, line, rect } from '../paint';
import type { Ctx } from '../paint';
import { PERSON_HEIGHT, drawThought, thoughtSize } from '../peopleArt';
import type { ThoughtIcon } from '../peopleArt';
import { WALL_HEIGHT } from '../storeArt';
import { customerSpot } from './facing';

/** Things drawn over the scene: signs, stock levels, thought bubbles and markings. */

export const LIGHTS = ['#ffd24a', '#e0382d', '#59b7ff', '#6fe07a'];

/** How full the shelves that match are, 0 to 1. */
export function stockOf(map: TileMap, matches: (shelf: Tile) => boolean): number {
  const shelves = map.shelves.filter(matches);
  const stock = shelves.reduce((sum, shelf) => sum + shelf.stock, 0);
  return stock / Math.max(1, shelves.length * STOCK.shelfCapacity);
}

export function stockBar(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  level: number,
): void {
  const colour = level > 0.5 ? '#5fc35a' : level > 0.25 ? '#f0a92e' : '#e0382d';
  rect(ctx, x, y, width, height, '#20262a');
  rect(ctx, x + 1, y + 1, (width - 2) * level, height - 2, colour);
}

export function drawFairyLights(ctx: Ctx, time: number): void {
  for (let i = 0; i < SHOP_WIDTH * 2; i++) {
    const sag = Math.abs((i % 8) - 4) * 1.6;
    const { x, y } = project(i / 2, MAP_HEIGHT - 0.4, 37 + sag);
    const colour = LIGHTS[i % LIGHTS.length];
    ctx.globalAlpha = Math.sin(time * 2.5 + i * 1.9) > -0.3 ? 1 : 0.4;
    circle(ctx, x, y, 2.2, colour);
  }
  ctx.globalAlpha = 1;
}

/** A ring on the floor, and a line to the lane they are heading for. */
export function drawGuardianMarkings(ctx: Ctx, { position, request, state }: Guardian): void {
  const here = project(position.x + 0.5, position.y + 0.5);
  if (request && state === GuardianState.Responding) {
    const { stand } = request.checkout.spot;
    const there = project(stand.x + 0.5, stand.y + 0.5);
    ctx.setLineDash([6, 5]);
    line(ctx, [here.x, here.y, there.x, there.y], 'rgba(179, 38, 30, 0.65)', 2);
    ctx.setLineDash([]);
  }
  ellipse(ctx, here.x, here.y, 20, 10, 'rgba(200, 210, 20, 0.55)');
}

export function drawThoughts(ctx: Ctx, store: Store): void {
  const { zoom } = store.camera;
  const { width, height } = thoughtSize(zoom);
  const placed: Point[] = [];
  interface Bubble {
    icon: ThoughtIcon;
    thought: Thought;
    head: Point;
    seconds: number;
  }
  const all: Bubble[] = [];
  for (const { current, help } of store.checkouts) {
    if (!current || !help || current.rowing > 0) continue;
    const { x, y } = customerSpot(current);
    const seconds = store.clock - help.raisedAt;
    const thought = thoughtFor(help.reason, seconds);
    all.push({ icon: help.reason, thought, head: project(x, y, PERSON_HEIGHT), seconds });
  }
  for (const customer of store.customers) {
    if (customer.rowing <= 0) continue;
    const { x, y } = customerSpot(customer);
    const thought = { text: grievance(customer), annoyed: true };
    const seconds = customer.rowing;
    all.push({ icon: 'anger', thought, head: project(x, y, PERSON_HEIGHT), seconds });
  }
  for (const { isAtCounter, position, waited } of store.couriers) {
    if (!isAtCounter) continue;
    const head = project(position.x + 0.5, position.y + 0.5, PERSON_HEIGHT);
    all.push({ icon: 'order', thought: courierThought(waited), head, seconds: waited });
  }
  const bubbles = all
    // Nearest first: bubbles further back are lifted clear of those in front.
    .sort((a, b) => b.head.y - a.head.y)
    .map((bubble) => {
      let lift = 0;
      const overlaps = (other: Point): boolean =>
        Math.abs(other.x - bubble.head.x) < width &&
        Math.abs(other.y - (bubble.head.y - lift)) < height;
      for (let hit = placed.find(overlaps); hit; hit = placed.find(overlaps)) {
        lift = bubble.head.y - hit.y + height;
      }
      placed.push({ x: bubble.head.x, y: bubble.head.y - lift });
      return { ...bubble, lift };
    });
  for (const { icon, thought, head, seconds, lift } of bubbles.reverse()) {
    drawThought(ctx, head, lift, icon, thought, seconds, zoom);
  }
}

export function drawSigns(ctx: Ctx, store: Store): void {
  const { units, entrance, exit } = LAYOUT;
  // Aisle signs hang between neighbouring units, and show how much is left of what they name.
  const aisleSigns = units.slice(0, -1).map((unit, index) => {
    const next = units[index + 1];
    const level = stockOf(
      store.map,
      (shelf) =>
        shelf.category === unit.right &&
        (shelf.x === unit.x + 1 || (shelf.x === next.x && shelf.y > 1)),
    );
    const at = project(unit.x + 3, 3.6, 52);
    sign(ctx, `${index + 1}  ${unit.right}`, at, '#25513f', level);
    return at;
  });
  const self = store.map.lanes.find((lane) => lane.kind === CheckoutKind.Self);
  if (self) {
    const last = self.queue[self.queue.length - 1];
    sign(ctx, 'Self-checkout', project(last.x + 1, last.y, 46), '#1d5da6');
  }
  drawWallLevels(ctx, store);
  for (const worker of [...store.cashiers, ...store.guardians]) {
    if (!worker.run?.filling) continue;
    const { x, y } = worker.position;
    const at = project(x + 0.5, y + 0.5, PERSON_HEIGHT + 14);
    const behind = aisleSigns.find(
      (sign) => Math.abs(sign.x - at.x) < 100 && Math.abs(sign.y - at.y) < 26,
    );
    sign(ctx, worker.run.sign, behind ? { x: at.x, y: behind.y - 26 } : at, '#8a5a14');
  }
  const { wallX, dividerY, freezer } = LAYOUT.backRooms;
  const freezerSign = project(wallX + 6, freezer + 2, 54);
  sign(ctx, 'Freezer −20°C', freezerSign, '#2f6f9e', store.stockroom.fill('frozen'));
  sign(ctx, 'Staff restaurant', project(wallX + 6, dividerY + 1, 42), '#3f6f9a');
  const { counter } = LAYOUT.collection;
  sign(ctx, 'Order collection', project(counter.x, counter.from, 60), '#0b7f79');
  for (const [text, door] of [
    ['Entrance', entrance],
    ['Exit', exit],
  ] as const) {
    sign(ctx, text, project(door.x + 1, door.y + 0.6, 54), '#25513f');
  }
}

/** Bars under the department names on the walls. */
export function drawWallLevels(ctx: Ctx, { map, stockroom }: Store): void {
  const { foodToGo, backWall, produceRows } = LAYOUT;
  const barY = WALL_HEIGHT - 37;
  const bar = (middle: number, level: number): void =>
    stockBar(ctx, middle * TILE_SIZE - 48, 0, 96, 5, level);
  for (const { category, from, to } of backWall) {
    const level = stockOf(map, (each) => each.y === 1 && each.category === category);
    onFront(ctx, from, 1, barY, () => bar((to - from + 1) / 2, level));
  }
  onFront(ctx, SHOP_WIDTH, 1, barY, () =>
    bar((map.width - SHOP_WIDTH) / 2, stockroom.fill('ambient')),
  );
  const isProduce = (each: Tile): boolean =>
    each.category === Category.Produce && each.y <= produceRows[produceRows.length - 1];
  onSide(ctx, 1, 8, barY, () => bar(2.8, stockOf(map, isProduce)));
  if (map.hasFoodToGo) {
    const level = stockOf(map, (each) => each.category === Category.FoodToGo);
    const { wallFrom, wallTo } = foodToGo;
    onSide(ctx, 1, wallTo + 1, barY, () => bar((wallTo - wallFrom + 1) / 2, level));
  }
}

export function sign(
  ctx: Ctx,
  text: string,
  { x, y }: Point,
  background: string,
  level?: number,
): void {
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(text).width + 14;
  rect(ctx, x - width / 2 + 1.5, y - 8, width, 20, 'rgba(0, 0, 0, 0.25)', 3);
  rect(ctx, x - width / 2, y - 10, width, 20, background, 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y + 0.5);
  if (level !== undefined) stockBar(ctx, x - width / 2, y + 10, width, 5, level);
}
