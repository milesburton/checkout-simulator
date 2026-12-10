import type { Point } from '../../sim/types';
import { shade } from '../iso';
import { circle, ellipse, line, noise, pick, rect } from '../paint';
import type { Ctx } from '../paint';
import { Action, GROCERIES, HAIR } from './look';
import type { Look } from './look';

/** Parts of a person: torso, head, and whatever is in their hands. */

interface Hand {
  forward: number;
  side: number;
  z: number;
}

/** Where a hand is at a given moment, or null to let it hang. The left one (-1) does most of the work. */
export function handAt(action: Action, side: number, beat: number): Hand | null {
  const wave = (speed: number, offset = 0): number => Math.sin(beat * speed + offset);
  const leads = side === -1;
  switch (action) {
    case Action.Waiting:
      return null;
    case Action.Reaching: {
      // The hands take turns, out to the shelf and back.
      const out = (wave(2.6, leads ? 0 : Math.PI) + 1) / 2;
      return { forward: 0.14 + out * 0.34, side: side * 0.14, z: 19 + out * 9 };
    }
    case Action.Scanning:
      return leads
        ? { forward: 0.36, side: wave(3.2) * 0.26, z: 21 + Math.abs(wave(3.2)) * 2 }
        : { forward: 0.28, side: 0.16, z: 20 };
    case Action.Tapping:
      return leads ? { forward: 0.34 + Math.max(0, wave(6)) * 0.09, side: -0.06, z: 26 } : null;
    case Action.Wiping:
      return leads
        ? { forward: 0.36 + wave(5) * 0.1, side: wave(5, Math.PI / 2) * 0.18, z: 19 }
        : { forward: 0.16, side: 0.2, z: 18 };
    case Action.Talking:
      return {
        forward: 0.22 + wave(3, side) * 0.06,
        side: side * (0.22 + Math.max(0, wave(1.7, side)) * 0.1),
        z: 21 + Math.max(0, wave(2.4, side * 2)) * 6,
      };
    case Action.Arguing:
      return { forward: 0.2, side: side * 0.3, z: 29 + wave(9, side * 1.4) * 7 };
    case Action.Phone:
      return leads ? { forward: 0.26, side: -0.05, z: 26 + wave(1.3) * 0.5 } : null;
    case Action.Radio:
      return leads ? { forward: 0.15, side: -0.12, z: 31 + wave(1.6) * 0.6 } : null;
    case Action.Writing:
      return leads
        ? { forward: 0.28, side: 0.02 + wave(8) * 0.035, z: 24 }
        : { forward: 0.25, side: 0.07, z: 22 };
    case Action.Wand:
      return leads ? { forward: 0.2, side: -0.24, z: 19 } : null;
    case Action.Waving:
      // Out to the side and up, sweeping the way the traffic should go.
      return leads
        ? { forward: 0.12 + wave(3.4) * 0.14, side: -0.36, z: 30 + wave(3.4, 1) * 3 }
        : null;
    case Action.Eating: {
      // From the plate up to the mouth, and a pause at each end.
      const up = Math.min(1, Math.max(0, wave(1.5) * 0.9 + 0.4));
      return leads
        ? { forward: 0.42 - up * 0.26, side: -0.1 + up * 0.08, z: 22 + up * 10 }
        : { forward: 0.34, side: 0.14, z: 21.5 };
    }
  }
}

export function drawInHand(ctx: Ctx, { x, y }: Point, { action, id }: Look, beat: number): void {
  switch (action) {
    case Action.Reaching:
    case Action.Scanning: {
      // Something different each time.
      const item = pick(GROCERIES, noise(id, Math.floor(beat / 1.96), 23));
      rect(ctx, x - 2.4, y - 6, 4.8, 6, item, 0.8);
      rect(ctx, x - 1.5, y - 4.6, 3, 1.8, 'rgba(255, 255, 255, 0.65)');
      break;
    }
    case Action.Wiping:
      ellipse(ctx, x, y + 1.2, 4.2, 2, '#7fc4e8');
      break;
    case Action.Phone:
      rect(ctx, x - 1.5, y - 4.6, 3, 5, '#15181b', 0.7);
      rect(ctx, x - 1, y - 4, 2, 3.6, '#a9dcff');
      break;
    case Action.Radio:
      rect(ctx, x - 1.4, y - 4, 2.8, 5, '#15181b', 0.6);
      line(ctx, [x + 0.8, y - 4, x + 0.8, y - 8], '#15181b', 0.9);
      break;
    case Action.Writing:
      rect(ctx, x - 3.4, y - 0.6, 5.4, 4, '#f7f5ea', 0.5);
      line(ctx, [x, y, x + 2, y - 4], '#1f4fb0', 1);
      break;
    case Action.Wand:
    case Action.Waving: {
      // An orange light stick, upright when waving and pointing down when not.
      const tilt = action === Action.Waving ? Math.sin(beat * 3.4) * 5 : 2;
      const reach = action === Action.Waving ? -11 : 9;
      line(ctx, [x, y, x + tilt, y + reach], '#ff7a1a', 2.6);
      line(ctx, [x, y, x + tilt * 0.6, y + reach * 0.6], '#ffd08a', 1);
      break;
    }
    case Action.Eating:
      line(ctx, [x, y, x - 0.6, y - 4], '#c9d0d4', 1);
      circle(ctx, x - 0.6, y - 4.4, 1.2, '#c9803a');
      break;
    default:
      break;
  }
}

type Joint = (forward: number, side: number, z: number) => Point;

export type Floor = (forward: number, side: number) => Point;

export function drawTorso(ctx: Ctx, joint: Joint, { top, vest }: Look): void {
  const outline = [
    joint(0, -0.15, 28),
    joint(0, 0.15, 28),
    joint(0, 0.11, 17),
    joint(0, -0.11, 17),
  ];
  ctx.fillStyle = top;
  ctx.strokeStyle = top;
  ctx.lineWidth = 6.4;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  outline.forEach((point, i) => (i ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.lineJoin = 'miter';
  // Light from the upper left.
  const middle = joint(0, 0, 23);
  ellipse(ctx, middle.x + 3.2, middle.y + 1, 2.4, 6.5, 'rgba(0, 0, 0, 0.16)');
  ellipse(ctx, middle.x - 3, middle.y - 2, 1.8, 5, 'rgba(255, 255, 255, 0.22)');
  if (!vest) return;
  for (const z of [20, 25]) {
    const left = joint(0, -0.18, z);
    const right = joint(0, 0.18, z);
    line(ctx, [left.x, left.y, right.x, right.y], '#f6f8f8', 1.7);
  }
}

export function drawHead(ctx: Ctx, joint: Joint, look: Look, skin: string, towards: number): void {
  const { id, headwear } = look;
  const hair = headwear ?? pick(HAIR, noise(id, 3));
  // Caps and hoods hide the difference between hairstyles.
  const style = headwear ? 0.3 : noise(id, 4);
  const bald = style < 0.08;
  const long = style > 0.55;
  const head = joint(0.02, 0, 35);
  const face = joint(0.09, 0, 34);
  const drawLongHair = (): void => {
    const back = joint(-0.06, 0, 31.5);
    ellipse(ctx, back.x, back.y, 4.4, 5.8, hair);
  };
  if (long && towards > -0.2) drawLongHair();
  circle(ctx, head.x, head.y + 4, 2.2, shade(skin, 0.8));
  circle(ctx, head.x, head.y, 4.8, bald ? skin : hair);
  if (towards > -0.55) {
    ellipse(ctx, face.x, face.y, 3.7, 4, skin);
    if (!bald) ellipse(ctx, head.x, head.y - 3, 4.3, 2.1, hair);
  }
  if (towards > 0.3) {
    for (const side of [-0.055, 0.055]) {
      const eye = joint(0.16, side, 35.2);
      circle(ctx, eye.x, eye.y, 0.6, '#1d1712');
    }
  }
  if (long && towards <= -0.2) drawLongHair();
  ellipse(ctx, head.x - 1.4, head.y - 2.8, 1.8, 1, 'rgba(255, 255, 255, 0.25)');
  if (look.santa) {
    ellipse(ctx, head.x, head.y - 2.6, 5, 1.6, '#ffffff');
    circle(ctx, head.x + 4.5, head.y - 5.5, 1.9, '#ffffff');
  }
}

export function drawUmbrella(ctx: Ctx, { x, y }: Point, colour: string): void {
  line(ctx, [x, y, x, y + 20], '#3b3f42', 1.2);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.ellipse(x, y + 3, 17, 13, 0, Math.PI, 0);
  ctx.quadraticCurveTo(x, y + 9, x - 17, y + 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const bend of [-9, 0, 9]) {
    ctx.moveTo(x, y - 10);
    ctx.quadraticCurveTo(x + bend * 0.9, y - 5, x + bend, y + 5);
  }
  ctx.stroke();
}
