import { TILE_SIZE as S } from '../data';
import { VEHICLE_LENGTH } from '../sim/CarPark';
import type { Vehicle } from '../sim/CarPark';
import { VehicleKind } from '../sim/types';
import type { Point } from '../sim/types';
import { project } from '../utils';
import { Sprite, polygon, shade, turnedBox } from './iso';
import { FONT, circle, line, rect } from './paint';
import type { Ctx } from './paint';

const CAR_COLOURS = ['#b9bec2', '#394249', '#e9ebea', '#8c2a2a', '#2f5680', '#7b8287', '#3f5a48'];
const SKIN = ['#f0c8a4', '#d9a577', '#a8714a', '#6f4a31'];
const COATS = ['#6b4fa3', '#1f7f86', '#b8443a', '#d08a2c', '#4a5a68'];
/** Shares no factor with the number of seats, so that everybody gets one of their own. */
const SEAT_STEP = 5;
const TAXI_COLOUR = '#1c1e21';
const POLICE_COLOUR = '#f6f7f5';
/** Directions that cars are pre-painted in. There can be a hundred of them in view. */
const HEADINGS = 48;
const sprites = new Map<string, Sprite>();

/** Draws a vehicle with its middle at (x, y) in tiles. Riders are drawn separately. */
export function drawVehicle(
  ctx: Ctx,
  { id, kind, colour, bay, aboard }: Vehicle,
  { x, y, heading }: Point & { heading: number },
  time: number,
): void {
  if (kind === VehicleKind.Car || kind === VehicleKind.Taxi) {
    const at = project(x, y);
    carSprite(
      kind === VehicleKind.Taxi ? TAXI_COLOUR : CAR_COLOURS[colour],
      heading,
      aboard > 0,
    ).draw(ctx, at.x, at.y);
    return;
  }
  if (kind === VehicleKind.Police) {
    const at = project(x, y);
    carSprite(POLICE_COLOUR, heading, false).draw(ctx, at.x, at.y);
    // Blue lights on the way here and while outside, but not for the drive back.
    if (bay !== null) drawBlueLights(ctx, { x, y }, heading, time);
    return;
  }
  const origin = project(x, y);
  ctx.save();
  ctx.translate(origin.x, origin.y);
  if (kind === VehicleKind.Bus) paintBus(ctx, heading, aboard, id);
  else if (kind === VehicleKind.Lorry) paintLorry(ctx, heading);
  else if (kind === VehicleKind.Tanker) paintTanker(ctx, heading);
  else paintTwoWheeler(ctx, heading, kind === VehicleKind.Moped);
  ctx.restore();
}

function drawBlueLights(ctx: Ctx, { x, y }: Point, heading: number, time: number): void {
  const lit = Math.floor(time * 5) % 2 === 0 ? -1 : 1;
  const side = lit * 0.38;
  const lamp = project(
    x - Math.cos(heading) * 0.5 - Math.sin(heading) * side,
    y - Math.sin(heading) * 0.5 + Math.cos(heading) * side,
    36,
  );
  circle(ctx, lamp.x, lamp.y, 13, 'rgba(50, 120, 255, 0.28)');
  circle(ctx, lamp.x, lamp.y, 6, 'rgba(90, 160, 255, 0.65)');
  circle(ctx, lamp.x, lamp.y, 2.6, '#e6f1ff');
}

function carSprite(colour: string, heading: number, hasPassenger: boolean): Sprite {
  const turns = heading / (Math.PI * 2);
  const step = Math.round((turns - Math.floor(turns)) * HEADINGS) % HEADINGS;
  const key = `${colour}:${step}:${hasPassenger}`;
  let sprite = sprites.get(key);
  if (!sprite) {
    const angle = (step / HEADINGS) * Math.PI * 2;
    sprite = new Sprite(140, 110, 70, 66, (ctx) => paintCar(ctx, colour, angle, hasPassenger));
    sprites.set(key, sprite);
  }
  return sprite;
}

/** Helpers for a body of a given size, centred on the origin and facing `heading`. */
class Body {
  private readonly cos: number;
  private readonly sin: number;

  constructor(
    private readonly ctx: Ctx,
    readonly heading: number,
    readonly length: number,
    readonly width: number,
  ) {
    this.cos = Math.cos(heading);
    this.sin = Math.sin(heading);
  }

  /** Floor position `forward` and `side` tiles from the middle. */
  floor(forward: number, side: number): Point {
    return {
      x: this.cos * forward - this.sin * side,
      y: this.sin * forward + this.cos * side,
    };
  }

  point(forward: number, side: number, z: number): Point {
    const { x, y } = this.floor(forward, side);
    return project(x, y, z);
  }

  shadow(): void {
    this.ctx.save();
    this.ctx.translate(2, 2);
    const { heading, length, width } = this;
    turnedBox(this.ctx, { x: 0, y: 0 }, heading, length + 0.1, width + 0.15, 0, 0, '#000000', 0.32);
    this.ctx.restore();
  }

  box(
    from: number,
    to: number,
    width: number,
    z: number,
    height: number,
    colour: string,
    side = 0,
  ): void {
    const centre = this.floor((from + to) / 2, side);
    turnedBox(this.ctx, centre, this.heading, to - from, width, z, height, colour);
  }

  /**
   * Draws on whichever long side faces the viewer, in floor units along and pixels down from `top`.
   * `fromFront` converts a distance from the front, and `mirrored` is true if text needs turning.
   */
  onSide(top: number, draw: (forward: (tiles: number) => number) => void): void {
    for (const side of [-1, 1]) {
      if (side * (this.cos - this.sin) <= 0.02) continue;
      const edge = (side * this.width) / 2;
      const back = this.point(-this.length / 2, edge, top);
      const front = this.point(this.length / 2, edge, top);
      // Always left to right on the screen, so that writing is never mirrored.
      const flipped = front.x < back.x;
      this.onPlane(flipped ? front : back, flipped ? back : front, this.length, () =>
        draw((tiles) => (flipped ? tiles : this.length - tiles) * S),
      );
    }
  }

  /** As onSide, for the front (1) or back (-1), if it can be seen. */
  onEnd(end: number, at: number, top: number, draw: () => void): void {
    if (end * (this.cos + this.sin) <= 0.02) return;
    const a = this.point(at, -this.width / 2, top);
    const b = this.point(at, this.width / 2, top);
    this.onPlane(a.x < b.x ? a : b, a.x < b.x ? b : a, this.width, draw);
  }

  private onPlane(from: Point, to: Point, tiles: number, draw: () => void): void {
    const { ctx } = this;
    ctx.save();
    ctx.transform(
      (to.x - from.x) / (tiles * S),
      (to.y - from.y) / (tiles * S),
      0,
      1,
      from.x,
      from.y,
    );
    draw();
    ctx.restore();
  }
}

function wheel(ctx: Ctx, x: number, y: number, radius = 8.5): void {
  circle(ctx, x, y, radius, '#17191b');
  circle(ctx, x, y, radius * 0.54, '#a9b0b4');
}

function paintCar(ctx: Ctx, colour: string, heading: number, hasPassenger: boolean): void {
  const body = new Body(ctx, heading, VEHICLE_LENGTH[VehicleKind.Car], 1.7);
  const { length, width } = body;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  body.shadow();
  body.box(-length / 2 + 0.1, length / 2 - 0.1, width - 0.16, 4, 4, '#25292c');
  body.box(-length / 2, length / 2, width, 7, 12, colour);
  body.onSide(19, (forward) => {
    if (colour === POLICE_COLOUR) {
      // Two rows of blue and yellow blocks.
      const block = (length * S) / 10;
      for (let i = 0; i < 20; i++) {
        const row = Math.floor(i / 10);
        const shadeOf = (i + row) % 2 === 0 ? '#1f4fb0' : '#e4e838';
        rect(ctx, (i % 10) * block, 1 + row * 4.5, block, 4.5, shadeOf);
      }
    }
    for (const along of [0.85, 3.25]) wheel(ctx, forward(along), 13.5);
    rect(ctx, 2, 4.5, length * S - 4, 1, 'rgba(0, 0, 0, 0.25)');
    rect(ctx, forward(2), 1.5, 1, 10, 'rgba(0, 0, 0, 0.3)');
  });
  for (const end of [-1, 1]) {
    body.onEnd(end, (end * length) / 2, 19, () => {
      const lamp = end === 1 ? '#f8f4da' : '#c22a20';
      rect(ctx, 3, 3, 12, 4.5, lamp, 1.5);
      rect(ctx, width * S - 15, 3, 12, 4.5, lamp, 1.5);
      rect(ctx, width * S * 0.34, 6, width * S * 0.32, 3.6, end === 1 ? '#f4f4f0' : '#e8c94a');
    });
  }

  // The cabin sits towards the back and narrows to the roof.
  const base = 19;
  const roof = 32;
  const foot = { front: 0.95, back: -1.65, side: width / 2 - 0.06 };
  const top = { front: 0.25, back: -1.25, side: width / 2 - 0.22 };
  for (const end of [-1, 1]) {
    if (end * (cos + sin) <= 0.02) continue;
    const [low, high] = end === 1 ? [foot.front, top.front] : [foot.back, top.back];
    polygon(
      ctx,
      [
        body.point(high, -top.side, roof),
        body.point(high, top.side, roof),
        body.point(low, foot.side, base),
        body.point(low, -foot.side, base),
      ],
      end === 1 ? '#3d505b' : '#2c3a43',
    );
  }
  for (const side of [-1, 1]) {
    if (side * (cos - sin) <= 0.02) continue;
    polygon(
      ctx,
      [
        body.point(top.back, side * top.side, roof),
        body.point(top.front, side * top.side, roof),
        body.point(foot.front, side * foot.side, base),
        body.point(foot.back, side * foot.side, base),
      ],
      '#222e35',
    );
    if (hasPassenger) {
      const head = body.point(-0.95, side * (foot.side - 0.1), base + 6);
      circle(ctx, head.x, head.y, 3.4, SKIN[1]);
    }
    const a = body.point(-0.5, side * top.side, roof);
    const b = body.point(-0.4, side * foot.side, base);
    line(ctx, [a.x, a.y, b.x, b.y], shade(colour, 0.7), 2.2);
  }
  polygon(
    ctx,
    [
      body.point(top.back, -top.side, roof),
      body.point(top.front, -top.side, roof),
      body.point(top.front, top.side, roof),
      body.point(top.back, top.side, roof),
    ],
    shade(colour, 1.08),
  );
  if (colour === POLICE_COLOUR) body.box(-0.65, -0.35, 1.1, roof, 4, '#2a62d8');
  if (colour === TAXI_COLOUR) {
    // The light goes out when the taxi is taken.
    body.box(-0.25, 0.1, 0.8, roof, 5, hasPassenger ? '#6d5c33' : '#ffc22e');
  }
}

function paintBus(ctx: Ctx, heading: number, aboard: number, id: number): void {
  const body = new Body(ctx, heading, VEHICLE_LENGTH[VehicleKind.Bus], 2.4);
  const { length, width } = body;
  const top = 58;
  body.shadow();
  body.box(-length / 2, length / 2, width, 5, top - 5, '#c0281f');
  body.onSide(top, (forward) => {
    rect(ctx, 8, 8, length * S - 16, 19, '#22303a', 3);
    const seats = Math.floor((length * S - 40) / 17);
    for (let i = 0; i < Math.min(aboard, seats); i++) {
      // Scattered, but everybody keeps the same seat.
      const seat = (i * SEAT_STEP) % seats;
      const x = 20 + seat * 17;
      rect(ctx, x - 6, 21, 12, 6, COATS[(i + id) % COATS.length], 2);
      circle(ctx, x, 17, 4.4, SKIN[(i * 3 + id) % SKIN.length]);
    }
    for (let x = 38; x < length * S - 10; x += 34) rect(ctx, x, 8, 2.5, 19, '#c0281f');
    rect(ctx, 0, 31, length * S, 3, '#f2ead6');
    ctx.fillStyle = '#f2ead6';
    ctx.font = `700 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('City Buses', (length * S) / 2, 43);
    for (const along of [1.7, 7.1]) wheel(ctx, forward(along), 49, 10);
  });
  body.onEnd(1, length / 2, top, () => {
    rect(ctx, 12, 3, width * S - 24, 9, '#15191c', 1.5);
    ctx.fillStyle = '#ffb52e';
    ctx.font = `700 8px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('42 Town centre', (width * S) / 2, 8);
    rect(ctx, 5, 14, width * S - 10, 20, '#2f414c', 2);
    for (const x of [5, width * S - 17]) rect(ctx, x, 42, 12, 5, '#f8f4da', 2);
  });
  body.onEnd(-1, -length / 2, top, () => {
    rect(ctx, 10, 8, width * S - 20, 14, '#2c3a43', 2);
    for (const x of [4, width * S - 11]) rect(ctx, x, 36, 7, 9, '#7c120c', 1);
  });
  body.box(-2.5, 0.5, 1.4, top, 4, '#a9241c');
}

function paintLorry(ctx: Ctx, heading: number): void {
  const body = new Body(ctx, heading, VEHICLE_LENGTH[VehicleKind.Lorry], 2.5);
  const { length, width } = body;
  const front = length / 2;
  const top = 66;
  const towardsViewer = Math.cos(heading) + Math.sin(heading) > 0;
  body.shadow();
  const drawTrailer = (): void => {
    body.box(-front, front - 2.4, width, 12, top - 12, '#eef0ec');
    body.onSide(top, (forward) => {
      const a = Math.min(forward(length), forward(2.4));
      const span = (length - 2.4) * S;
      rect(ctx, a, 14, span, 24, '#25513f');
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 18px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Fresh food daily', a + span / 2, 26.5);
    });
    body.onEnd(-1, -front, top, () => {
      rect(ctx, 3, 3, width * S - 6, 46, '#c9cfcc');
      rect(ctx, (width * S) / 2 - 0.8, 3, 1.6, 46, '#7c8583');
    });
  };
  const drawCab = (): void => {
    body.box(front - 2.1, front, width - 0.1, 8, 44, '#2c6e53');
    body.onSide(52, (forward) => {
      const a = Math.min(forward(0.3), forward(1.5));
      rect(ctx, a, 5, 1.2 * S, 15, '#22303a', 2);
    });
    body.onEnd(1, front, 52, () => {
      rect(ctx, 5, 5, width * S - 10, 16, '#2f414c', 2);
      for (let y = 25; y < 35; y += 3) rect(ctx, 20, y, width * S - 40, 1.4, '#173f2f');
      for (const x of [5, width * S - 17]) rect(ctx, x, 35, 12, 5, '#f8f4da', 1.5);
    });
  };
  body.box(-front, front - 0.2, width - 0.5, 6, 6, '#25292c');
  if (towardsViewer) {
    drawTrailer();
    drawCab();
  } else {
    drawCab();
    drawTrailer();
  }
  body.onSide(20, (forward) => {
    for (const along of [1.2, 7.1, 8.4]) wheel(ctx, forward(along), 10, 10);
  });
}

/** A fuel tanker: a cab pulling a long silver tank, with hazard plates. */
function paintTanker(ctx: Ctx, heading: number): void {
  const body = new Body(ctx, heading, VEHICLE_LENGTH[VehicleKind.Tanker], 2.4);
  const { length, width } = body;
  const front = length / 2;
  const towardsViewer = Math.cos(heading) + Math.sin(heading) > 0;
  body.shadow();
  const drawTank = (): void => {
    // Rounded by stacking: a wide middle band between narrower top and bottom.
    body.box(-front + 0.2, front - 2.6, width - 0.5, 12, 6, '#a9b3b9');
    body.box(-front + 0.1, front - 2.5, width - 0.1, 18, 22, '#d5dbde');
    body.box(-front + 0.2, front - 2.6, width - 0.5, 40, 6, '#eef1f2');
    body.box(-front + 1, -front + 2.2, 0.6, 46, 2, '#6c767c');
    body.box(-1, 0.2, 0.6, 46, 2, '#6c767c');
    body.onSide(40, (forward) => {
      const a = Math.min(forward(length - 0.4), forward(2.8));
      const span = (length - 3.2) * S;
      rect(ctx, a, 6, span, 5, '#c8102e');
      ctx.fillStyle = '#1d2a33';
      ctx.font = `800 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PETROLEUM', a + span / 2, 20);
    });
    body.onEnd(-1, -front + 0.1, 36, () => {
      rect(ctx, (width * S) / 2 - 14, 4, 28, 18, '#f28c1c', 2);
      ctx.fillStyle = '#1d1d1d';
      ctx.font = `700 9px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('1203', (width * S) / 2, 16);
    });
  };
  const drawCab = (): void => {
    body.box(front - 2.1, front, width - 0.1, 8, 44, '#1f3f6e');
    body.onSide(52, (forward) => {
      const a = Math.min(forward(0.3), forward(1.5));
      rect(ctx, a, 5, 1.2 * S, 15, '#22303a', 2);
    });
    body.onEnd(1, front, 52, () => {
      rect(ctx, 5, 5, width * S - 10, 16, '#2f414c', 2);
      for (const x of [5, width * S - 17]) rect(ctx, x, 35, 12, 5, '#f8f4da', 1.5);
    });
  };
  body.box(-front, front - 0.2, width - 0.5, 6, 6, '#25292c');
  if (towardsViewer) {
    drawTank();
    drawCab();
  } else {
    drawCab();
    drawTank();
  }
  body.onSide(20, (forward) => {
    for (const along of [1.2, 7.1, 8.4]) wheel(ctx, forward(along), 10, 10);
  });
}

function paintTwoWheeler(ctx: Ctx, heading: number, isMoped: boolean): void {
  const body = new Body(ctx, heading, 1.6, 0.4);
  body.shadow();
  const parts: { at: number; draw: () => void }[] = [-0.58, 0.58].map((at) => ({
    at,
    draw: () => body.box(at - 0.22, at + 0.22, 0.09, 0, isMoped ? 10 : 12, '#1b1d1f'),
  }));
  if (isMoped) {
    parts.push(
      { at: -0.35, draw: () => body.box(-0.7, 0, 0.3, 8, 8, '#12b5ad') },
      { at: -0.3, draw: () => body.box(-0.66, 0, 0.26, 16, 2.5, '#26292b') },
      { at: 0.1, draw: () => body.box(0, 0.4, 0.3, 6, 3, '#26292b') },
      { at: 0.45, draw: () => body.box(0.36, 0.5, 0.36, 7, 17, '#12b5ad') },
    );
  } else {
    parts.push(
      { at: 0, draw: () => body.box(-0.5, 0.5, 0.06, 10, 2, '#d2442f') },
      { at: -0.28, draw: () => body.box(-0.3, -0.24, 0.06, 12, 6, '#d2442f') },
      { at: -0.27, draw: () => body.box(-0.4, -0.16, 0.14, 18, 2, '#26292b') },
      { at: 0.46, draw: () => body.box(0.44, 0.5, 0.06, 12, 10, '#d2442f') },
    );
  }
  parts.push({ at: 0.47, draw: () => body.box(0.42, 0.48, 0.56, 23, 2, '#26292b') });
  const direction = Math.cos(heading) + Math.sin(heading) > 0 ? 1 : -1;
  parts.sort((a, b) => (a.at - b.at) * direction).forEach((part) => part.draw());
}
