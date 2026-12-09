import { Mobility } from '../sim/types';
import type { Point } from '../sim/types';
import { project } from '../utils';
import { shade, turnedBox } from './iso';
import { circle, line, noise, pick } from './paint';
import type { Ctx } from './paint';

/** A point `forward` and `side` tiles from somebody's centre line, on the floor. */
export type Floor = (forward: number, side: number) => Point;

/** Ways of getting about in which the person sits. */
export const SEATED: ReadonlySet<Mobility> = new Set([
  Mobility.Wheelchair,
  Mobility.PushedWheelchair,
  Mobility.Scooter,
]);

const FRAMES = ['#2f3b4a', '#1f5f8b', '#6b2f3f', '#3c4f3a', '#3a3a3e'];
const SCOOTERS = ['#b3261e', '#1f5f8b', '#2f6b3a', '#8c6a12', '#4a3a6b'];
const PUSHCHAIRS = ['#2b3e57', '#6b2f4f', '#3d5a40', '#5c5c62', '#8a4b22'];
const BABY_SKIN = ['#f0c8a4', '#e0ac84', '#c08a5e', '#8d5a38', '#5e3a24'];

export interface Ride {
  ctx: Ctx;
  floor: Floor;
  heading: number;
  id: number;
  /** Items to show on a lap, in a scooter basket or under a pushchair. */
  items: number;
  /** Shopping colours to pick from. */
  groceries: readonly string[];
  /** Which side of the body is further from the viewer: 1 or -1. */
  farSide: number;
  /** Whether they face the viewer: their back is then the far side. */
  facingViewer: boolean;
}

/** A wheel standing upright, `side` tiles out from the centre line. */
function wheel(
  { ctx, floor }: Ride,
  forward: number,
  side: number,
  radius: number,
  height: number,
  colour: string,
  width: number,
): void {
  const points: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const spot = floor(forward + Math.cos(angle) * radius, side);
    const point = project(spot.x, spot.y, height + Math.sin(angle) * height);
    points.push(point.x, point.y);
  }
  line(ctx, points, colour, width);
}

function at(ride: Ride, forward: number, side: number, z: number): Point {
  const spot = ride.floor(forward, side);
  return project(spot.x, spot.y, z);
}

/** Shopping as a few boxes, from `forward` onwards. */
function packs(ride: Ride, forward: number, z: number, most: number): void {
  const count = Math.min(most, Math.ceil(ride.items / 4));
  for (let i = 0; i < count; i++) {
    const spot = ride.floor(forward + (i % 2) * 0.1, (i < 2 ? -0.06 : 0.06) * (i % 2 ? 1 : -1));
    const colour = pick(ride.groceries, noise(ride.id, i, 5));
    turnedBox(ride.ctx, spot, ride.heading, 0.1, 0.12, z, 3 + (i % 3), colour);
  }
}

/**
 * The parts of a wheelchair, scooter or pushchair behind somebody (`front` false) or in front of
 * them (`front` true). The person is drawn in between.
 */
export function drawRide(mobility: Mobility, ride: Ride, front: boolean): void {
  switch (mobility) {
    case Mobility.Wheelchair:
    case Mobility.PushedWheelchair:
      drawWheelchair(ride, front, mobility === Mobility.PushedWheelchair);
      break;
    case Mobility.Scooter:
      drawScooter(ride, front);
      break;
    case Mobility.Pushchair:
      drawPushchair(ride);
      break;
    case Mobility.OnFoot:
      break;
  }
}

function drawWheelchair(ride: Ride, front: boolean, pushed: boolean): void {
  const { ctx, floor, heading, farSide, facingViewer } = ride;
  const frame = pick(FRAMES, noise(ride.id, 31));
  const backrest = (): void => {
    turnedBox(ctx, floor(-0.2, 0), heading, 0.05, 0.4, 9, 14, shade(frame, 0.8));
    if (!pushed) return;
    for (const side of [-0.17, 0.17]) {
      const top = at(ride, -0.22, side, 23);
      const grip = at(ride, -0.32, side, 22);
      line(ctx, [top.x, top.y, grip.x, grip.y], '#1b1d20', 2);
    }
  };
  const bigWheel = (side: number): void => {
    wheel(ride, -0.04, side * 0.26, 0.22, 6.5, '#202326', 2.2);
    wheel(ride, -0.04, side * 0.29, 0.19, 6.5, '#b9c0c4', 0.9);
    const hub = at(ride, -0.04, side * 0.26, 6.5);
    circle(ctx, hub.x, hub.y, 1.2, '#b9c0c4');
  };
  if (!front) {
    bigWheel(farSide);
    for (const side of [-0.16, 0.16]) {
      const castor = at(ride, 0.34, side, 1.5);
      circle(ctx, castor.x, castor.y, 1.5, '#202326');
    }
    turnedBox(ctx, floor(0.38, 0), heading, 0.12, 0.3, 1.5, 1, '#5c6368');
    turnedBox(ctx, floor(0.04, 0), heading, 0.42, 0.42, 8.5, 1.8, frame);
    if (facingViewer) backrest();
    return;
  }
  if (!facingViewer) backrest();
  bigWheel(-farSide);
  // Shopping on their lap.
  if (ride.items > 0) {
    turnedBox(ctx, floor(0.16, 0), heading, 0.26, 0.3, 11, 3, '#48545b');
    packs(ride, 0.1, 14, 3);
  }
}

function drawScooter(ride: Ride, front: boolean): void {
  const { ctx, floor, heading, farSide, facingViewer } = ride;
  const body = pick(SCOOTERS, noise(ride.id, 32));
  const tiller = (): void => {
    const foot = at(ride, 0.58, 0, 5);
    const top = at(ride, 0.44, 0, 16);
    line(ctx, [foot.x, foot.y, top.x, top.y], '#2a2d30', 2.4);
    const left = at(ride, 0.44, -0.16, 16);
    const right = at(ride, 0.44, 0.16, 16);
    line(ctx, [left.x, left.y, right.x, right.y], '#1b1d20', 2);
    turnedBox(ctx, floor(0.66, 0), heading, 0.2, 0.3, 9, 6, '#9aa5ab', 0.85);
    packs(ride, 0.6, 10, 2);
  };
  const backrest = (): void =>
    turnedBox(ctx, floor(-0.2, 0), heading, 0.07, 0.4, 10, 11, shade('#2a2d30', 1.2));
  if (!front) {
    for (const [forward, side] of [
      [-0.32, farSide * 0.2],
      [0.62, farSide * 0.2],
    ] as const) {
      wheel(ride, forward, side, 0.08, 2.6, '#202326', 2.4);
    }
    turnedBox(ctx, floor(0.16, 0), heading, 1.05, 0.46, 2, 3.5, body);
    turnedBox(ctx, floor(0.62, 0), heading, 0.3, 0.42, 3, 4, shade(body, 0.85));
    const post = at(ride, -0.02, 0, 5.5);
    line(ctx, [post.x, post.y, post.x, post.y - 3], '#2a2d30', 2);
    turnedBox(ctx, floor(0.02, 0), heading, 0.42, 0.42, 8, 2.5, '#2a2d30');
    if (facingViewer) backrest();
    else tiller();
    return;
  }
  if (facingViewer) tiller();
  else backrest();
  for (const forward of [-0.32, 0.62]) {
    wheel(ride, forward, -farSide * 0.2, 0.08, 2.6, '#202326', 2.4);
  }
}

function drawPushchair(ride: Ride): void {
  const { ctx, floor, heading } = ride;
  const fabric = pick(PUSHCHAIRS, noise(ride.id, 33));
  for (const [forward, side] of [
    [0.4, -0.16],
    [0.4, 0.16],
    [0.9, -0.15],
    [0.9, 0.15],
  ] as const) {
    wheel(ride, forward, side, 0.07, 2.4, '#1d1f22', 1.8);
  }
  // Frame from the wheels up to the handle.
  for (const side of [-0.15, 0.15]) {
    const back = at(ride, 0.4, side, 2.4);
    const handle = at(ride, 0.3, side, 20);
    const nose = at(ride, 0.9, side, 2.4);
    const seat = at(ride, 0.62, side, 9);
    line(ctx, [back.x, back.y, handle.x, handle.y], '#6c757b', 1.3);
    line(ctx, [nose.x, nose.y, seat.x, seat.y], '#6c757b', 1.3);
  }
  const left = at(ride, 0.3, -0.16, 20);
  const right = at(ride, 0.3, 0.16, 20);
  line(ctx, [left.x, left.y, right.x, right.y], '#1b1d20', 2.2);
  // Shopping in the tray underneath.
  turnedBox(ctx, floor(0.64, 0), heading, 0.4, 0.3, 2.5, 2, '#2a2d30');
  packs(ride, 0.54, 4.5, 3);
  turnedBox(ctx, floor(0.64, 0), heading, 0.42, 0.34, 8, 6, fabric);
  const baby = at(ride, 0.58, 0, 16.5);
  circle(ctx, baby.x, baby.y, 3, pick(BABY_SKIN, noise(ride.id, 34)));
  turnedBox(ctx, floor(0.52, 0), heading, 0.18, 0.36, 12, 8, shade(fabric, 0.75));
}
