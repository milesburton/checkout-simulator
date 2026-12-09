import type { Thought } from '../../sim/thoughts';
import { HelpReason } from '../../sim/types';
import type { Point } from '../../sim/types';
import { FONT, at, circle, ellipse, line, rect } from '../paint';
import type { Ctx } from '../paint';

/** Thought bubbles over people who are waiting for something. */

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

export function wrap(ctx: Ctx, text: string, width: number): string[] {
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
