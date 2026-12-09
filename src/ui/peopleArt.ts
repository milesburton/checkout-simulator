import type { Thought } from '../sim/thoughts';
import { HelpReason, Mobility } from '../sim/types';
import type { Point } from '../sim/types';
import { SEATED, drawRide } from './mobilityArt';
import { project } from '../utils';
import { shade, turnedBox } from './iso';
import { FONT, at, circle, ellipse, line, noise, pick, rect } from './paint';
import type { Ctx } from './paint';

const SKIN = ['#f0c8a4', '#e0ac84', '#c08a5e', '#8d5a38', '#5e3a24'];
const HAIR = ['#1f1612', '#3d2819', '#6b4526', '#b98d4f', '#8f8d8a', '#8a3f1d'];
const TROUSERS = ['#2c3646', '#3b3b3d', '#5b4c3c', '#1f2630', '#4a5a75'];
export const GROCERIES = ['#c8352d', '#e2b722', '#4f9a45', '#f1ece0', '#2f7fb8', '#b87333'];

/** Height of the top of somebody's head, in pixels. */
export const PERSON_HEIGHT = 40;

export enum Carrying {
  Nothing,
  Basket,
  Trolley,
  Bag,
  /** A roll cage of stock from the back. */
  Cage,
  /** A pump truck: bare, with a full pallet, or with a stack of empty ones. */
  PumpTruck,
  FullPallet,
  EmptyPallets,
  FrozenPallet,
  /** A mop, with a bucket alongside. */
  Mop,
  /** Somebody else's wheelchair: the hands are on its handles, which belong to the chair. */
  Handles,
}

/** What somebody's hands are doing while they stand or sit in one place. */
export enum Action {
  /** Shifting from foot to foot. */
  Waiting,
  /** Taking things off a shelf, or putting them on it. */
  Reaching,
  /** Passing shopping over a scanner. */
  Scanning,
  /** Pressing buttons or holding out a card. */
  Tapping,
  Wiping,
  Talking,
  Arguing,
  Phone,
  Radio,
  Writing,
  Eating,
}

export interface Pose {
  /** Where they stand, in tiles. */
  x: number;
  y: number;
  /** Direction they face on the floor, in radians. 0 is along +x. */
  heading: number;
  /** Walking cycle, in radians. */
  stride: number;
  walking: boolean;
}

export interface Look {
  id: number;
  top: string;
  carrying: Carrying;
  /** Items visible in the basket or trolley. */
  items: number;
  /** High-visibility vest. */
  vest?: boolean;
  /** Colour of a cap or hood. */
  headwear?: string;
  seated?: boolean;
  /** White trim and a bobble on the headwear. */
  santa?: boolean;
  /** Colour of an insulated delivery bag on their back. */
  backpack?: string;
  umbrella?: string;
  /** In a wheelchair, on a scooter or pushing a pushchair. */
  mobility?: Mobility;
  /** Busy with their hands while standing still. */
  working?: boolean;
  action?: Action;
  /** Seconds of animation, for moving their hands. */
  time?: number;
}

const PUSHED: ReadonlySet<Carrying> = new Set([
  Carrying.Trolley,
  Carrying.Cage,
  Carrying.PumpTruck,
  Carrying.FullPallet,
  Carrying.EmptyPallets,
  Carrying.FrozenPallet,
  Carrying.Mop,
  Carrying.Handles,
]);

/**
 * A person built from joints in 3D, so they can face any way. Parts are drawn far side first.
 */
export function drawPerson(ctx: Ctx, pose: Pose, look: Look): void {
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  /** A point `forward` and `side` tiles from the body's centre line. */
  const floor = (forward: number, side: number): Point => ({
    x: pose.x + cos * forward - sin * side,
    y: pose.y + sin * forward + cos * side,
  });
  const mobility = look.mobility ?? Mobility.OnFoot;
  const rides = SEATED.has(mobility);
  const seated = look.seated === true || rides;
  /** Sitting lowers everything above the knees. */
  const drop = seated ? 6 : 0;
  const still = !pose.walking;
  // Out of step with each other, so that a queue does not move as one.
  const beat = (look.time ?? 0) + noise(look.id, 21) * 40;
  const lean = still && !seated ? Math.sin(beat * 1.1) * 0.025 : 0;
  const breath = still ? Math.sin(beat * 2.2) * 0.35 : Math.abs(Math.sin(pose.stride)) * 1.1;
  const joint = (forward: number, side: number, z: number): Point => {
    const upper = z > 10;
    const point = floor(forward, side + (upper ? lean : 0));
    return project(point.x, point.y, upper ? z - drop + breath : z);
  };
  const { id } = look;
  const skin = pick(SKIN, noise(id, 1));
  const trousers = pick(TROUSERS, noise(id, 2));
  const swing = pose.walking ? Math.sin(pose.stride) : 0;
  const legSwing = rides ? 0 : swing;
  const pushing =
    mobility === Mobility.Pushchair || mobility === Mobility.Scooter || PUSHED.has(look.carrying);
  /** How far they face the viewer, from -1 (back turned) to 1. */
  const towards = (cos + sin) / Math.SQRT2;
  /** Which side of the body is further from the viewer. */
  const farSide = cos - sin > 0 ? -1 : 1;

  const feet = project(pose.x, pose.y);
  ellipse(ctx, feet.x + 2, feet.y + 1, 10, 5, 'rgba(25, 20, 15, 0.26)');
  const drawCarried = (): void => {
    if (look.carrying === Carrying.Cage) drawCage(ctx, floor, pose.heading, look);
    else if (look.carrying === Carrying.Trolley) drawTrolley(ctx, floor, pose.heading, look);
    else if (look.carrying === Carrying.Mop) drawMop(ctx, floor, pose);
    else if (look.carrying === Carrying.Handles) return;
    else if (pushing) drawPumpTruck(ctx, floor, pose.heading, look);
    else if (look.carrying !== Carrying.Nothing) drawHandheld(ctx, floor, pose.heading, look);
  };
  const ride = {
    ctx,
    floor,
    heading: pose.heading,
    id,
    items: look.items,
    groceries: GROCERIES,
    farSide,
    facingViewer: towards > 0,
  };
  const carriedInFront = pushing ? towards > 0 : farSide === -1;
  if (mobility === Mobility.Pushchair) {
    if (!carriedInFront) drawRide(mobility, ride, false);
  } else if (mobility !== Mobility.OnFoot) {
    drawRide(mobility, ride, false);
  } else if (!carriedInFront) {
    drawCarried();
  }

  ctx.lineCap = 'round';
  for (const side of [farSide, -farSide]) {
    const hip = joint(0, side * 0.08, 17);
    const reach = legSwing * side * 0.2 + (seated ? 0.28 : 0);
    const foot = joint(reach, side * 0.09, 2);
    const toe = joint(reach + 0.1, side * 0.09, 1.4);
    line(ctx, [foot.x, foot.y, toe.x, toe.y], '#e4e1da', 3.2);
    const leg = side === farSide ? shade(trousers, 0.75) : trousers;
    const knee = seated ? joint(0.28, side * 0.09, 10) : hip;
    line(ctx, [hip.x, hip.y, knee.x, knee.y, foot.x, foot.y], leg, 4.6);
  }

  const drawArm = (side: number): void => {
    const shoulder = joint(0, side * 0.2, 28);
    const busy = still && look.action !== undefined ? handAt(look.action, side, beat) : null;
    let hand = joint(0.06 - swing * side * 0.16, side * 0.25, 17.5);
    let elbow = joint(0.02 - swing * side * 0.05, side * 0.25, 22.5);
    if (pushing) {
      hand = joint(0.3, side * 0.14, 20);
      elbow = joint(0.12, side * 0.21, 22);
    }
    if (mobility === Mobility.Scooter) {
      hand = joint(0.42, side * 0.15, 21.5);
      elbow = joint(0.2, side * 0.22, 21);
    }
    if (mobility === Mobility.Wheelchair && pose.walking) {
      // Hands on the rims, pushing round.
      hand = joint(-0.02 + Math.sin(pose.stride) * 0.12, side * 0.3, 19);
      elbow = joint(-0.12, side * 0.28, 22);
    }
    // One hand stays on the trolley, or holds the basket.
    if (busy && (side === -1 || look.carrying === Carrying.Nothing)) {
      hand = joint(busy.forward, busy.side, busy.z);
      elbow = joint(busy.forward * 0.45, side * 0.24, (busy.z + 24) / 2 - 1.5);
    }
    line(
      ctx,
      [shoulder.x, shoulder.y, elbow.x, elbow.y, hand.x, hand.y],
      shade(look.top, side === farSide ? 0.7 : 0.88),
      3.8,
    );
    circle(ctx, hand.x, hand.y, 1.8, skin);
    if (busy && side === -1 && look.action !== undefined) drawInHand(ctx, hand, look, beat);
  };
  const drawBackpack = (): void => {
    if (!look.backpack) return;
    turnedBox(ctx, floor(-0.3, 0), pose.heading, 0.34, 0.42, 17 - drop, 16, look.backpack);
  };
  if (towards > 0) drawBackpack();
  drawArm(farSide);
  drawTorso(ctx, joint, look);
  drawArm(-farSide);
  ctx.lineCap = 'butt';
  drawHead(ctx, joint, look, skin, towards);
  if (towards <= 0) drawBackpack();
  if (look.umbrella) drawUmbrella(ctx, joint(0.05, 0, 50), look.umbrella);

  if (mobility === Mobility.Pushchair) {
    if (carriedInFront) drawRide(mobility, ride, true);
  } else if (mobility !== Mobility.OnFoot) {
    drawRide(mobility, ride, true);
  } else if (carriedInFront) {
    drawCarried();
  }
}

const CARER_TOPS = ['#5b6770', '#7a4f6d', '#3f6f8f', '#8a7a52', '#4f6b4f'];

/** A shopper, with whoever is pushing them if they are pushed in a wheelchair. */
export function drawShopper(ctx: Ctx, pose: Pose, look: Look): void {
  if (look.mobility !== Mobility.PushedWheelchair) {
    drawPerson(ctx, pose, look);
    return;
  }
  const behind = 0.62;
  const carer: Pose = {
    ...pose,
    x: pose.x - Math.cos(pose.heading) * behind,
    y: pose.y - Math.sin(pose.heading) * behind,
  };
  const carerLook: Look = {
    id: look.id + 50_000,
    top: pick(CARER_TOPS, noise(look.id, 35)),
    carrying: Carrying.Handles,
    items: 0,
    time: look.time,
    umbrella: look.umbrella,
  };
  const chair = { ...look, umbrella: undefined };
  // Whichever of the two is further from the viewer goes first.
  const carerFirst = Math.cos(pose.heading) + Math.sin(pose.heading) > 0;
  if (carerFirst) drawPerson(ctx, carer, carerLook);
  drawPerson(ctx, pose, chair);
  if (!carerFirst) drawPerson(ctx, carer, carerLook);
}

interface Hand {
  forward: number;
  side: number;
  z: number;
}

/** Where a hand is at a given moment, or null to let it hang. The left one (-1) does most of the work. */
function handAt(action: Action, side: number, beat: number): Hand | null {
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
    case Action.Eating: {
      // From the plate up to the mouth, and a pause at each end.
      const up = Math.min(1, Math.max(0, wave(1.5) * 0.9 + 0.4));
      return leads
        ? { forward: 0.42 - up * 0.26, side: -0.1 + up * 0.08, z: 22 + up * 10 }
        : { forward: 0.34, side: 0.14, z: 21.5 };
    }
  }
}

function drawInHand(ctx: Ctx, { x, y }: Point, { action, id }: Look, beat: number): void {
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
    case Action.Eating:
      line(ctx, [x, y, x - 0.6, y - 4], '#c9d0d4', 1);
      circle(ctx, x - 0.6, y - 4.4, 1.2, '#c9803a');
      break;
    default:
      break;
  }
}

type Joint = (forward: number, side: number, z: number) => Point;
type Floor = (forward: number, side: number) => Point;

function drawTorso(ctx: Ctx, joint: Joint, { top, vest }: Look): void {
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

function drawHead(ctx: Ctx, joint: Joint, look: Look, skin: string, towards: number): void {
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

function drawUmbrella(ctx: Ctx, { x, y }: Point, colour: string): void {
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

function drawMop(ctx: Ctx, floor: Floor, { heading, stride }: Pose): void {
  const bucket = floor(0.35, 0.5);
  turnedBox(ctx, bucket, heading, 0.34, 0.28, 1, 9, '#f2c531');
  turnedBox(ctx, bucket, heading, 0.26, 0.2, 10, 0.5, '#7fb3cc');
  const head = floor(0.62, Math.sin(stride) * 0.3);
  const grip = floor(0.26, 0);
  const foot = project(head.x, head.y, 2);
  const top = project(grip.x, grip.y, 26);
  line(ctx, [foot.x, foot.y, top.x, top.y], '#b98d5c', 1.8);
  turnedBox(ctx, head, heading, 0.14, 0.4, 0, 3, '#e8ecee');
}

/** Folding yellow sign beside a spill or somebody cleaning, and the wet patch itself. */
export function drawWetFloor(ctx: Ctx, { x, y }: Point, spilt: boolean): void {
  const middle = project(x, y);
  const size = spilt ? 1 : 0.8;
  const colour = spilt ? 'rgba(150, 95, 50, 0.5)' : 'rgba(120, 175, 205, 0.3)';
  ellipse(ctx, middle.x, middle.y, 22 * size, 10 * size, colour);
  ellipse(ctx, middle.x + 13 * size, middle.y + 5, 9 * size, 4 * size, colour);
}

export function drawWetFloorSign(ctx: Ctx, { x, y }: Point): void {
  const foot = project(x, y);
  ctx.fillStyle = '#f2c531';
  ctx.beginPath();
  ctx.moveTo(foot.x - 6, foot.y);
  ctx.lineTo(foot.x - 2.5, foot.y - 19);
  ctx.lineTo(foot.x + 2.5, foot.y - 19);
  ctx.lineTo(foot.x + 6, foot.y);
  ctx.fill();
  rect(ctx, foot.x - 1, foot.y - 14, 2, 6, '#26292b');
  rect(ctx, foot.x - 1, foot.y - 6.5, 2, 2, '#26292b');
}

function drawPumpTruck(ctx: Ctx, floor: Floor, heading: number, look: Look): void {
  const centre = floor(0.95, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 22, 11, 'rgba(25, 20, 15, 0.24)');
  const handle = floor(0.36, 0);
  const drawHandle = (): void => turnedBox(ctx, handle, heading, 0.12, 0.3, 2, 18, '#e0b02c');
  const facesAway = Math.cos(heading) + Math.sin(heading) < 0;
  if (!facesAway) drawHandle();
  for (const side of [-0.2, 0.2]) {
    turnedBox(ctx, floor(0.95, side), heading, 1.05, 0.16, 2, 2, '#e0b02c');
  }
  const pallet = (z: number): void => turnedBox(ctx, centre, heading, 0.95, 0.8, z, 3, '#b98d5c');
  if (look.carrying === Carrying.FullPallet || look.carrying === Carrying.FrozenPallet) {
    const colours =
      look.carrying === Carrying.FrozenPallet
        ? ['#9fd0e8', '#dcecf4', '#6fb1d4']
        : ['#b98d5c', '#c79c6b', '#d9d4c4'];
    pallet(4);
    for (let layer = 0; layer < 3; layer++) {
      const tint = pick(colours, noise(look.id, layer, 8));
      turnedBox(ctx, centre, heading, 0.86, 0.72, 7 + layer * 9, 8.6, tint);
    }
    // Stretch wrap.
    turnedBox(ctx, centre, heading, 0.9, 0.76, 7, 27, '#e6f0f4', 0.25);
  } else if (look.carrying === Carrying.EmptyPallets) {
    for (let i = 0; i < 4; i++) pallet(4 + i * 4);
  }
  if (facesAway) drawHandle();
}

/** Taller than its contents, with cardboard boxes inside. `items` is what is left to unload. */
function drawCage(ctx: Ctx, floor: Floor, heading: number, { id, items }: Look): void {
  const centre = floor(0.7, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 16, 8, 'rgba(25, 20, 15, 0.24)');
  turnedBox(ctx, centre, heading, 0.74, 0.6, 3, 2, '#6d777d');
  const layers = Math.ceil(items / 40);
  for (let layer = 0; layer < layers; layer++) {
    const tint = pick(['#b98d5c', '#c79c6b', '#a87c4c'], noise(id, layer, 8));
    turnedBox(ctx, centre, heading, 0.64, 0.5, 5 + layer * 10, 9.5, tint);
  }
  turnedBox(ctx, centre, heading, 0.74, 0.6, 5, 34, '#cfd8dc', 0.2);
  for (const [f, s] of [
    [0.33, -0.3],
    [0.33, 0.3],
    [1.07, -0.3],
    [1.07, 0.3],
  ]) {
    const corner = floor(f, s);
    const foot = project(corner.x, corner.y);
    line(ctx, [foot.x, foot.y, foot.x, foot.y - 39], '#7b868c', 1.3);
  }
}

function drawTrolley(ctx: Ctx, floor: Floor, heading: number, { id, items }: Look): void {
  const centre = floor(0.66, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 13, 6, 'rgba(25, 20, 15, 0.2)');
  for (const [f, s] of [
    [0.4, -0.17],
    [0.4, 0.17],
    [0.92, -0.17],
    [0.92, 0.17],
  ]) {
    const spot = floor(f, s);
    const top = project(spot.x, spot.y, 10);
    line(ctx, [top.x, top.y, top.x, top.y + 9], '#7b868c', 1);
    circle(ctx, top.x, top.y + 9, 1.4, '#23282b');
  }
  turnedBox(ctx, centre, heading, 0.64, 0.44, 9, 1, '#9aa5ab');
  const visible = Math.min(8, Math.ceil(items / 6));
  const packs = Array.from({ length: visible }, (_, i) => ({
    spot: floor(0.45 + (i % 4) * 0.14, i < 4 ? -0.1 : 0.1),
    colour: pick(GROCERIES, noise(id, i, 5)),
    height: 7 + noise(id, i, 6) * 6,
  })).sort((a, b) => a.spot.x + a.spot.y - b.spot.x - b.spot.y);
  for (const { spot, colour, height } of packs) {
    turnedBox(ctx, spot, heading, 0.13, 0.17, 10, height, colour);
  }
  turnedBox(ctx, centre, heading, 0.64, 0.44, 10, 9, '#dbe3e7', 0.32);
  const corners = [floor(0.34, -0.22), floor(0.98, -0.22), floor(0.98, 0.22), floor(0.34, 0.22)];
  const rim = corners.flatMap((corner) => {
    const point = project(corner.x, corner.y, 19);
    return [point.x, point.y];
  });
  line(ctx, [...rim, rim[0], rim[1]], '#7b868c', 1.2);
  const left = floor(0.31, -0.2);
  const right = floor(0.31, 0.2);
  const a = project(left.x, left.y, 20.5);
  const b = project(right.x, right.y, 20.5);
  line(ctx, [a.x, a.y, b.x, b.y], '#2f7a4a', 2);
}

/** A basket or a carrier bag in the right hand. */
function drawHandheld(ctx: Ctx, floor: Floor, heading: number, look: Look): void {
  const centre = floor(0.06, 0.34);
  const grip = project(centre.x, centre.y, 17.5);
  if (look.carrying === Carrying.Bag) {
    line(ctx, [grip.x - 2, grip.y + 5, grip.x, grip.y, grip.x + 2, grip.y + 5], '#8f7f58', 1);
    turnedBox(ctx, centre, heading, 0.28, 0.16, 4, 9, '#e6dabb');
    return;
  }
  turnedBox(ctx, centre, heading, 0.38, 0.25, 7, 5, '#48545b');
  for (let i = 0; i < Math.min(3, look.items); i++) {
    const spot = floor(-0.05 + i * 0.11, 0.34);
    turnedBox(ctx, spot, heading, 0.1, 0.16, 12, 2.5, pick(GROCERIES, noise(look.id, i, 5)));
  }
  line(ctx, [grip.x - 4, grip.y + 6, grip.x, grip.y, grip.x + 4, grip.y + 6], '#20262a', 1.1);
}

/** A basket or trolley somebody left on the floor when they walked out. */
export function drawLeftBehind(
  ctx: Ctx,
  { x, y }: Point,
  { id, items, trolley }: { id: number; items: number; trolley: boolean },
): void {
  const heading = noise(id, 41) * Math.PI * 2;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const back = trolley ? 0.66 : 0;
  const floor: Floor = (forward, side) => ({
    x: x + cos * (forward - back) - sin * side,
    y: y + sin * (forward - back) + cos * side,
  });
  const look: Look = { id, top: '', carrying: Carrying.Nothing, items };
  if (trolley) {
    drawTrolley(ctx, floor, heading, look);
    return;
  }
  const centre = floor(0, 0);
  const shadow = project(centre.x, centre.y);
  ellipse(ctx, shadow.x + 1, shadow.y + 1, 7, 3.5, 'rgba(25, 20, 15, 0.22)');
  turnedBox(ctx, centre, heading, 0.42, 0.28, 0, 6, '#48545b');
  for (let i = 0; i < Math.min(3, items); i++) {
    const spot = floor(-0.12 + i * 0.12, 0);
    turnedBox(ctx, spot, heading, 0.1, 0.16, 6, 3, pick(GROCERIES, noise(id, i, 5)));
  }
}

/** A packed app order on the collection counter, with its label. */
export function drawOrderBag(ctx: Ctx, centre: Point, id: number): void {
  const heading = (noise(id, 17) - 0.5) * 0.6;
  turnedBox(ctx, centre, heading, 0.26, 0.2, 17, 11 + noise(id, 3) * 3, '#c99a62');
  turnedBox(ctx, centre, heading, 0.12, 0.21, 22, 4, '#ffffff');
}

const MOODS = ['#d64534', '#e8873a', '#e8c23a', '#8fbf45', '#3fa34d'];

/** A small face over somebody's head: red and frowning to green and smiling, for 0 to 100. */
export function drawMoodFace(ctx: Ctx, { x, y }: Point, mood: number): void {
  const colour = MOODS[Math.min(MOODS.length - 1, Math.floor((mood / 100) * MOODS.length))];
  circle(ctx, x, y, 3.6, 'rgba(20, 20, 20, 0.55)');
  circle(ctx, x, y, 3, colour);
  circle(ctx, x - 1.1, y - 0.7, 0.45, '#1d1712');
  circle(ctx, x + 1.1, y - 0.7, 0.45, '#1d1712');
  // Corners of the mouth go up when happy and down when not.
  const bend = ((mood - 50) / 50) * 1.2;
  ctx.strokeStyle = '#1d1712';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(x - 1.4, y + 1.2 - bend * 0.5);
  ctx.quadraticCurveTo(x, y + 1.2 + bend, x + 1.4, y + 1.2 - bend * 0.5);
  ctx.stroke();
}

// --- Thought bubbles -----------------------------------------------------------------------

/** Zoom from which the words are big enough to read inside the bubble. */
export const THOUGHT_TEXT_ZOOM = 1.6;

const BUBBLE_WIDTH = 60;

export type ThoughtIcon = HelpReason | 'order' | 'anger';

/** Size of a bubble at this zoom, including its puffs. */
export function thoughtSize(zoom: number): { width: number; height: number } {
  return { width: BUBBLE_WIDTH + 4, height: (zoom >= THOUGHT_TEXT_ZOOM ? 54 : 27) + 8 };
}

/**
 * A cloud with an icon and how long the customer has waited. Zoomed in, it spells the thought out.
 * `head` is the top of the customer's head, in world pixels, and `lift` raises the cloud clear of
 * others.
 */
export function drawThought(
  ctx: Ctx,
  head: Point,
  lift: number,
  reason: ThoughtIcon,
  thought: Thought,
  seconds: number,
  zoom: number,
): void {
  const detailed = zoom >= THOUGHT_TEXT_ZOOM;
  const height = detailed ? 54 : 27;
  const cx = head.x + 4;
  const cy = head.y - 17 - lift - height / 2;
  const fill = thought.annoyed ? '#ffe3dc' : '#ffffff';
  const edge = thought.annoyed ? '#b3261e' : '#54616b';

  // Outline first, then the same shapes slightly smaller, which merges the puffs into one cloud.
  for (const [grow, colour] of [
    [1.5, edge],
    [0, fill],
  ] as const) {
    circle(ctx, head.x + 2, head.y - 4, 2 + grow, colour);
    for (let up = 10; up <= 10 + lift; up += 9) {
      circle(ctx, head.x + 4, head.y - up, 3.4 + grow, colour);
    }
    cloud(ctx, cx, cy, BUBBLE_WIDTH, height, grow, colour);
  }

  const iconY = detailed ? cy - height / 2 + 12 : cy;
  drawThoughtIcon(ctx, reason, cx - 14, iconY);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = edge;
  ctx.font = `700 ${seconds < 100 ? 13 : 11}px ${FONT}`;
  ctx.fillText(`${Math.floor(seconds)}s`, cx + 11, iconY + 0.5);
  if (!detailed) return;
  ctx.fillStyle = '#2a2f33';
  ctx.font = `600 7px ${FONT}`;
  wrap(ctx, thought.text, BUBBLE_WIDTH - 6).forEach((text, i) => {
    ctx.fillText(text, cx, iconY + 17 + i * 8);
  });
}

function cloud(
  ctx: Ctx,
  cx: number,
  cy: number,
  w: number,
  h: number,
  grow: number,
  fill: string,
): void {
  const left = cx - w / 2;
  const top = cy - h / 2;
  rect(ctx, left - grow, top - grow, w + grow * 2, h + grow * 2, fill, 11);
  for (let i = 0; i < 4; i++) {
    const x = left + 10 + (i * (w - 20)) / 3;
    const r = (i % 2 ? 9 : 7.5) + grow;
    circle(ctx, x, top + 5, r, fill);
    circle(ctx, x, top + h - 5, r, fill);
  }
}

function wrap(ctx: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    const joined = last === undefined ? word : `${last} ${word}`;
    if (last === undefined || ctx.measureText(joined).width > width) lines.push(word);
    else lines[lines.length - 1] = joined;
  }
  return lines;
}

function drawThoughtIcon(ctx: Ctx, reason: ThoughtIcon, x: number, y: number): void {
  at(ctx, x, y, 0, () => {
    switch (reason) {
      case 'order':
        // Paper bag with a receipt stapled to it.
        rect(ctx, -7, -9, 14, 19, '#c99a62', 1);
        rect(ctx, -7, -9, 14, 3.5, '#a97c48', 1);
        rect(ctx, -3.5, -3, 7, 9, '#ffffff');
        for (const y of [-1, 1.4, 3.8]) rect(ctx, -2, y, 4, 1, '#59636a');
        break;
      case 'anger':
        circle(ctx, 0, 0, 10, '#e0382d');
        line(ctx, [-6.5, -5, -2, -2.5], '#3d0c08', 1.8);
        line(ctx, [6.5, -5, 2, -2.5], '#3d0c08', 1.8);
        circle(ctx, -3.5, -0.5, 1.4, '#3d0c08');
        circle(ctx, 3.5, -0.5, 1.4, '#3d0c08');
        ellipse(ctx, 0, 5, 4, 2.4, '#3d0c08');
        break;
      case HelpReason.AgeCheck:
        // Wine bottle.
        rect(ctx, -2, -11, 4, 8, '#1f4a30', 1);
        rect(ctx, -2.2, -11.5, 4.4, 3.5, '#8c1f2f', 1);
        rect(ctx, -4.5, -4.5, 9, 15, '#1f4a30', 2.5);
        rect(ctx, -4.5, 0, 9, 6, '#f2e8cf');
        rect(ctx, -2.5, 2.2, 5, 1.4, '#8c1f2f');
        break;
      case HelpReason.MisBag:
        // Carrier bag with a warning on it.
        ctx.strokeStyle = '#8a6a35';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, -4, 4, Math.PI, 0);
        ctx.stroke();
        rect(ctx, -7.5, -4.5, 15, 14.5, '#e0b667', 1.5);
        rect(ctx, -1.2, -2, 2.4, 6.5, '#b3261e');
        rect(ctx, -1.2, 5.8, 2.4, 2.2, '#b3261e');
        break;
      case HelpReason.Suspicion:
        // Security badge.
        ctx.fillStyle = '#1d2b45';
        ctx.beginPath();
        ctx.moveTo(0, -11);
        ctx.lineTo(8.5, -7.5);
        ctx.quadraticCurveTo(8.5, 5, 0, 10.5);
        ctx.quadraticCurveTo(-8.5, 5, -8.5, -7.5);
        ctx.fill();
        rect(ctx, -1.3, -6.5, 2.6, 8, '#f5c93b');
        rect(ctx, -1.3, 3.2, 2.6, 2.6, '#f5c93b');
        break;
      case HelpReason.Reach:
        // The wheelchair sign.
        rect(ctx, -9.5, -9.5, 19, 19, '#1f5fae', 3);
        circle(ctx, -0.5, -6, 1.9, '#ffffff');
        line(ctx, [-0.5, -3.5, -0.5, 2, 4.5, 2, 6, 6.5], '#ffffff', 1.8);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-1.5, 3, 5, Math.PI * 0.55, Math.PI * 1.85);
        ctx.stroke();
        break;
      case HelpReason.ForgottenScan:
        // Barcode with the scanner's red line.
        rect(ctx, -9, -7, 18, 14, '#ffffff', 1);
        [-7.5, -5, -3.4, -0.6, 1.2, 4, 6.2].forEach((bar, i) =>
          rect(ctx, bar, -5.5, i % 3 ? 1 : 1.9, 11, '#1d2226'),
        );
        line(ctx, [-10, 0, 10, 0], '#e0382d', 1.6);
        break;
    }
  });
}
