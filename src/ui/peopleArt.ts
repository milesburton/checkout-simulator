import { Mobility } from '../sim/types';
import type { Point } from '../sim/types';
import { SEATED, drawRide } from './mobilityArt';
import { project } from '../utils';
import { shade, turnedBox } from './iso';
import { circle, ellipse, line, noise, pick } from './paint';
import type { Ctx } from './paint';
import { drawHead, drawInHand, drawTorso, drawUmbrella, handAt } from './peopleArt/body';
import { drawCage, drawHandheld, drawMop, drawPumpTruck, drawTrolley } from './peopleArt/carried';
import { Carrying, GROCERIES, SKIN, TROUSERS } from './peopleArt/look';
import type { Look, Pose } from './peopleArt/look';

export { Action, Carrying, GROCERIES, PERSON_HEIGHT } from './peopleArt/look';
export type { Look, Pose } from './peopleArt/look';
export {
  drawLeftBehind,
  drawMoodFace,
  drawOrderBag,
  drawWetFloor,
  drawWetFloorSign,
} from './peopleArt/props';
export { drawPatient } from './peopleArt/stretcher';
export { THOUGHT_TEXT_ZOOM, drawThought, thoughtSize } from './peopleArt/thoughts';
export type { ThoughtIcon } from './peopleArt/thoughts';

/** People, drawn from joints in 3D so they can face any way. The parts are in peopleArt/. */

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
