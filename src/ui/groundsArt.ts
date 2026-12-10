import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE as S } from '../data';
import { CAR_PARK, columnCentre } from '../sim/CarPark';
import { Season, Weather } from '../sim/types';
import { project, unproject } from '../utils';
import { drawForecourtGround } from './forecourtArt';
import { Sprite, box, onFront, onTop, polygon } from './iso';
import { FONT, circle, ellipse, line, noise, rect } from './paint';
import type { Ctx } from './paint';

/** Visible part of the world, in world pixels. */
export interface View {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const TREE_SPACING = 3.4;

/** Trees are painted once and stamped, because there can be hundreds in view. */
const treeSprites = new Map<boolean, Sprite[]>();

function treesFor(snowy: boolean): Sprite[] {
  let trees = treeSprites.get(snowy);
  if (!trees) {
    trees = Array.from(
      { length: 6 },
      (_, i) => new Sprite(96, 116, 44, 98, (ctx) => paintTree(ctx, i, snowy)),
    );
    treeSprites.set(snowy, trees);
  }
  return trees;
}

const GRASS: Readonly<Record<Weather, string>> = {
  [Weather.Fine]: '#7d9a5c',
  [Weather.Rain]: '#66864f',
  [Weather.Snow]: '#e8edf0',
  [Weather.Cold]: '#9db09a',
  [Weather.Hot]: '#a9a45c',
};

/** Grass, trees and the car park. Nothing here is tall and close enough to hide the store. */
export function drawGrounds(ctx: Ctx, view: View, weather: Weather): void {
  rect(ctx, view.left, view.top, view.right - view.left, view.bottom - view.top, GRASS[weather]);
  onTop(ctx, 0, 0, 0, () => {
    drawTarmac(ctx);
    if (weather === Weather.Snow) drawSettledSnow(ctx);
    if (weather === Weather.Rain) drawPuddles(ctx);
  });
  drawTrolleyPark(ctx);
  drawTrees(ctx, view, weather === Weather.Snow);
}

export function visible(view: View, { x, y }: { x: number; y: number }, margin = 110): boolean {
  return (
    x > view.left - margin &&
    x < view.right + margin &&
    y > view.top - margin &&
    y < view.bottom + margin
  );
}

function area(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, colour: string): void {
  rect(ctx, x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S, colour);
}

/** Writing on the ground, centred on a position in tiles. */
function marking(ctx: Ctx, text: string, x: number, y: number, size: number): void {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x * S, y * S);
}

const PAINT = '#dcdcd5';

/** Flat surfaces, in floor units. */
function drawTarmac(ctx: Ctx): void {
  const { left, right, top, bottom, pavement, road, busStop, yard, serviceRoad } = CAR_PARK;

  // Footpaths: along the front of the store, and round to the bus stop.
  area(ctx, -200, top + 1.4, 260, top + pavement, '#c2bdb2');
  area(ctx, left - 3, top + 1.4, left - 1, road.top, '#c2bdb2');
  area(ctx, busStop.x - 6, road.top - 2, left - 1, road.top, '#c2bdb2');

  area(ctx, left - 0.3, top, right + 0.3, bottom + 0.3, '#cfcabd');
  area(ctx, left, top, right, bottom, '#5f6366');
  area(ctx, left, top, right, top + pavement, '#c2bdb2');
  for (let x = left; x < right; x++) {
    rect(ctx, x * S, top * S, 1, pavement * S, 'rgba(70, 65, 55, 0.22)');
  }
  for (let y = 1; y < pavement; y++) {
    rect(ctx, left * S, (top + y) * S, (right - left) * S, 1, 'rgba(70, 65, 55, 0.22)');
  }
  area(ctx, left, top + pavement - 0.15, right, top + pavement, '#e0dcd1');

  // The public road, with a way in on the left and a way out on the right.
  area(ctx, -200, road.top - 0.3, 260, road.bottom + 0.3, '#cfcabd');
  area(ctx, -200, road.top, 260, road.bottom, '#55595c');
  for (let x = -200; x < 260; x += 4) {
    const middle = (road.top + road.bottom) / 2;
    area(ctx, x, middle - 0.06, x + 2, middle + 0.06, '#e6e4dc');
  }
  area(ctx, left - 0.6, bottom - 1, left + 5, road.top, '#5f6366');
  area(ctx, right - 5, bottom - 1, right, road.top, '#5f6366');

  // Yard for lorries, and the road to it.
  area(ctx, yard.left, yard.top, yard.right, yard.bottom, '#8d8f8d');
  area(ctx, serviceRoad.left, yard.bottom - 1, serviceRoad.right, road.top, '#5f6366');
  ctx.fillStyle = '#e0b02c';
  for (const y of [12.9, 16.1]) rect(ctx, yard.left * S, y * S - 2, 11 * S, 4, '#e0b02c');
  ctx.fillStyle = '#e8e6de';
  marking(ctx, 'DELIVERIES ONLY', yard.left + 8, yard.bottom - 1.6, 30);

  // Bus stop, painted on the road.
  ctx.fillStyle = '#e0b02c';
  ctx.strokeStyle = '#e0b02c';
  ctx.lineWidth = 3;
  ctx.strokeRect((busStop.x - 5.5) * S, (road.top + 0.3) * S, 11 * S, 2.9 * S);
  marking(ctx, 'BUS STOP', busStop.x, road.top + 1.75, 46);

  drawForecourtGround(ctx);
  drawBays(ctx);
  // The building's shadow on the ground to its right.
  rect(ctx, MAP_WIDTH * S, 10, 22, MAP_HEIGHT * S, 'rgba(25, 30, 20, 0.22)');
}

function drawBays(ctx: Ctx): void {
  const { left, right, lanes, laneWidth, rows, walkways, trolleyReturns, accessible } = CAR_PARK;
  const { firstBayX, bayWidth, bayDepth, baysPerRow, courierBays, taxiRank } = CAR_PARK;
  for (const row of rows) {
    for (let i = 0; i <= baysPerRow; i++) {
      rect(ctx, (firstBayX + i * bayWidth) * S - 1.5, row.top * S, 3, bayDepth * S, PAINT);
    }
  }
  for (const y of [rows[1].top, rows[3].top]) {
    rect(ctx, firstBayX * S, y * S - 1.5, baysPerRow * bayWidth * S, 3, PAINT);
  }
  const last = rows[rows.length - 1].top + bayDepth;
  for (const column of [walkways.entrance, walkways.exit]) {
    const x = columnCentre(column);
    const half = bayWidth / 2;
    area(ctx, x - half, rows[0].top, x + half, last, '#a8705c');
    // Zebra crossings wherever the path meets a lane.
    for (const lane of lanes.slice(0, 2)) {
      area(ctx, x - half, lane, x + half, lane + laneWidth, '#5f6366');
      for (let y = 6; y < laneWidth * S; y += 24) {
        rect(ctx, (x - half) * S, lane * S + y, bayWidth * S, 12, '#e6e4dc');
      }
    }
  }
  for (const column of trolleyReturns) {
    const x = columnCentre(column);
    for (const row of rows) {
      area(ctx, x - 1.2, row.top + 0.1, x + 1.2, row.top + bayDepth - 0.1, '#74797c');
    }
  }
  for (const column of accessible) {
    const x = columnCentre(column);
    const y = rows[0].top + bayDepth / 2;
    area(ctx, x - 0.8, y - 0.8, x + 0.8, y + 0.8, '#2b62b0');
    circle(ctx, x * S - 2, y * S - 15, 4, '#ffffff');
    line(ctx, [x * S - 2, y * S - 9, x * S - 1, y * S + 2, x * S + 10, y * S + 2], '#ffffff', 4);
    line(ctx, [x * S + 10, y * S + 2, x * S + 14, y * S + 14], '#ffffff', 4);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x * S - 1, y * S + 6, 11, 0.3, Math.PI * 1.35);
    ctx.stroke();
  }
  for (let i = 0; i <= courierBays.count; i++) {
    const x = (courierBays.x + i * courierBays.width) * S;
    rect(ctx, x - 1, courierBays.y * S, 2, courierBays.depth * S, '#12b5ad');
  }
  ctx.strokeStyle = '#ffc22e';
  ctx.lineWidth = 3;
  ctx.strokeRect((taxiRank.x - 2.4) * S, (taxiRank.y - 1) * S, 4.8 * S, 2 * S);
  ctx.fillStyle = '#ffc22e';
  marking(ctx, 'TAXI', taxiRank.x, taxiRank.y, 34);

  // Arrows for the one-way lanes.
  ctx.fillStyle = PAINT;
  for (const lane of lanes) {
    for (let x = left + 10; x < right - 8; x += 18) {
      const y = (lane + laneWidth / 2) * S;
      rect(ctx, x * S, y - 2, 40, 4, PAINT);
      ctx.beginPath();
      ctx.moveTo(x * S + 38, y - 9);
      ctx.lineTo(x * S + 58, y);
      ctx.lineTo(x * S + 38, y + 9);
      ctx.fill();
    }
  }
}

/** A thin cover everywhere, worn away where wheels and feet go. */
function drawSettledSnow(ctx: Ctx): void {
  const { left, right, top, bottom, lanes, road, yard, serviceRoad } = CAR_PARK;
  const cover = 'rgba(240, 245, 248, 0.5)';
  area(ctx, left, top, right, bottom, cover);
  area(ctx, -200, road.top, 260, road.bottom, 'rgba(240, 245, 248, 0.3)');
  area(ctx, yard.left, yard.top, yard.right, yard.bottom, cover);
  area(ctx, serviceRoad.left, yard.bottom, serviceRoad.right, road.top, cover);
  const track = 'rgba(80, 86, 92, 0.5)';
  for (const y of lanes) {
    for (const offset of [2.1, 3.6])
      area(ctx, left + 2, y + offset, right - 2, y + offset + 0.35, track);
  }
  for (const offset of [0.95, 2.4, 4.4, 5.85]) {
    area(ctx, -200, road.top + offset, 260, road.top + offset + 0.35, track);
  }
  area(ctx, left, top + 1.9, right, top + 2.9, 'rgba(120, 118, 110, 0.35)');
}

function drawPuddles(ctx: Ctx): void {
  const { left, right, top, bottom, road } = CAR_PARK;
  area(ctx, left, top, right, bottom, 'rgba(25, 32, 42, 0.25)');
  area(ctx, -200, road.top, 260, road.bottom, 'rgba(25, 32, 42, 0.25)');
  for (let i = 0; i < 70; i++) {
    const x = left + noise(i, 1, 9) * (right - left);
    const y = top + 3 + noise(i, 2, 9) * (bottom - top - 4);
    const size = 14 + noise(i, 3, 9) * 34;
    ellipse(ctx, x * S, y * S, size * 1.5, size, 'rgba(165, 190, 215, 0.3)');
  }
}

/** Things outside that are tall enough for people and cars to pass behind. */
export function outdoorFixtures(
  season: Season,
): { x: number; y: number; draw: (ctx: Ctx) => void }[] {
  const { trolleyReturns, rows, bayDepth, busShelter } = CAR_PARK;
  const trolleyReturn = new Sprite(170, 110, 110, 24, (ctx) => drawTrolleyReturn(ctx, 0, 0));
  const fixtures = trolleyReturns.flatMap((column) =>
    rows.map((row) => {
      const x = columnCentre(column);
      return {
        x,
        y: row.top + bayDepth / 2,
        draw: (ctx: Ctx) => {
          const at = project(x - 1, row.top + 0.4);
          trolleyReturn.draw(ctx, at.x, at.y);
        },
      };
    }),
  );
  const stop = busShelter;
  fixtures.push({ ...stop, draw: (ctx) => drawBusShelter(ctx, stop.x, stop.y) });
  if (season === Season.Christmas) {
    const tree = { x: 27.5, y: MAP_HEIGHT + 1.3 };
    fixtures.push({ ...tree, draw: (ctx) => drawChristmasTree(ctx, tree.x, tree.y) });
  }
  return fixtures;
}

function drawTrolleyReturn(ctx: Ctx, x: number, y: number): void {
  box(ctx, x, y, 0, 0.08, 4.2, 14, '#8e999f');
  for (let i = 0; i < 5; i++) {
    box(ctx, x + 0.65, y + 0.5 + i * 0.45, 6, 0.7, 0.36, 9, i % 2 ? '#8e999f' : '#b1bbc0');
  }
  box(ctx, x + 1.92, y, 0, 0.08, 4.2, 14, '#8e999f');
}

function drawBusShelter(ctx: Ctx, x: number, y: number): void {
  box(ctx, x, y, 0, 5, 0.1, 42, '#a9c4cf');
  box(ctx, x + 0.5, y + 0.35, 8, 4, 0.35, 3, '#c0281f');
  box(ctx, x, y - 0.1, 42, 5, 1.3, 3, '#3f4a50');
  const pole = project(x + 6, y + 1);
  line(ctx, [pole.x, pole.y, pole.x, pole.y - 58], '#59636a', 2.4);
  onFront(ctx, x + 5.6, y + 1, 62, () => {
    rect(ctx, 0, 0, 28, 20, '#c0281f', 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUS', 14, 10.5);
  });
}

function drawChristmasTree(ctx: Ctx, x: number, y: number): void {
  const foot = project(x, y);
  ellipse(ctx, foot.x + 5, foot.y + 2, 30, 13, 'rgba(25, 35, 15, 0.3)');
  box(ctx, x - 0.35, y - 0.35, 0, 0.7, 0.7, 12, '#8c2a2a');
  for (let tier = 0; tier < 6; tier++) {
    const base = foot.y - 12 - tier * 15;
    const half = 31 - tier * 4.6;
    ctx.fillStyle = tier % 2 ? '#1f5a37' : '#25683f';
    ctx.beginPath();
    ctx.moveTo(foot.x - half, base);
    ctx.quadraticCurveTo(foot.x, base + 11, foot.x + half, base);
    ctx.lineTo(foot.x, base - 30);
    ctx.fill();
    for (let i = 0; i < 5 - Math.floor(tier / 2); i++) {
      const across = (noise(tier, i, 3) - 0.5) * half * 1.5;
      const colours = ['#ffd24a', '#e0382d', '#59b7ff', '#ffffff'];
      circle(ctx, foot.x + across, base - 2 - noise(tier, i, 4) * 6, 2.3, colours[(tier + i) % 4]);
    }
  }
  ctx.fillStyle = '#ffd24a';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const reach = i % 2 ? 3.2 : 8;
    ctx.lineTo(foot.x + Math.cos(angle) * reach, foot.y - 118 + Math.sin(angle) * reach);
  }
  ctx.fill();
}

function drawTrees(ctx: Ctx, view: View, snowy: boolean): void {
  const trees = treesFor(snowy);
  const corners = [
    unproject({ x: view.left, y: view.top }),
    unproject({ x: view.right, y: view.top }),
    unproject({ x: view.left, y: view.bottom + 110 }),
    unproject({ x: view.right, y: view.bottom + 110 }),
  ];
  const cell = (values: number[], pickEnd: (...all: number[]) => number): number =>
    Math.round(pickEnd(...values) / TREE_SPACING);
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const [x0, x1] = [cell(xs, Math.min), cell(xs, Math.max)];
  const [y0, y1] = [cell(ys, Math.min), cell(ys, Math.max)];
  // Far to near, one diagonal at a time, so that nearer trees overlap those behind.
  for (let diagonal = x0 + y0; diagonal <= x1 + y1; diagonal++) {
    for (let gx = Math.max(x0, diagonal - y1); gx <= Math.min(x1, diagonal - y0); gx++) {
      const gy = diagonal - gx;
      if (noise(gx, gy, 4) < 0.5) continue;
      const x = (gx + noise(gx, gy, 1) * 0.6) * TREE_SPACING;
      const y = (gy + noise(gx, gy, 2) * 0.6) * TREE_SPACING;
      const position = project(x, y);
      if (nearBuildings(x, y) || !visible(view, position)) continue;
      trees[Math.floor(noise(gx, gy, 3) * 6)].draw(ctx, position.x, position.y);
    }
  }
}

/** Trees rise up the screen, so those in front of something need more clearance. */
function nearBuildings(x: number, y: number): boolean {
  const besideStore = x > -2 && x < MAP_WIDTH + 6 && y > -2 && y < MAP_HEIGHT + 1;
  const { left, right, top, bottom, road, yard, serviceRoad } = CAR_PARK;
  const onCarPark = x > left - 5 && x < right + 5 && y > top - 2 && y < bottom + 5;
  const onRoad = y > road.top - 2 && y < road.bottom + 5;
  const onPath = y > top - 0.5 && y < top + 7;
  const inYard = x > yard.left - 1 && x < yard.right + 5 && y > yard.top - 2 && y < yard.bottom + 5;
  const onService = x > serviceRoad.left - 2 && x < serviceRoad.right + 5 && y > yard.top;
  const { forecourt } = CAR_PARK;
  const onForecourt =
    x > forecourt.left - 2 && x < forecourt.right + 5 && y > forecourt.top - 2 && y < road.top;
  return (
    besideStore ||
    onCarPark ||
    onRoad ||
    onPath ||
    inYard ||
    onForecourt ||
    (onService && y < road.top)
  );
}

function drawTrolleyPark(ctx: Ctx): void {
  const x = 9;
  const y = CAR_PARK.top + 0.7;
  for (let i = 0; i < 12; i++) {
    for (let row = 0; row < 2; row++) {
      box(ctx, x + i * 0.42, y + row * 0.8, 7, 0.36, 0.6, 9, i % 2 ? '#8e999f' : '#b1bbc0');
    }
  }
  polygon(
    ctx,
    [
      project(x - 0.4, y - 0.2, 44),
      project(x + 5.6, y - 0.2, 44),
      project(x + 5.6, y + 1.8, 44),
      project(x - 0.4, y + 1.8, 44),
    ],
    'rgba(205, 232, 242, 0.45)',
  );
  for (const [px, py] of [
    [x - 0.4, y + 1.8],
    [x + 5.6, y + 1.8],
    [x + 5.6, y - 0.2],
  ]) {
    const foot = project(px, py);
    line(ctx, [foot.x, foot.y, foot.x, foot.y - 44], '#4f5a60', 1.8);
  }
}

/** The trunk's foot is at the origin. */
function paintTree(ctx: Ctx, variant: number, snowy: boolean): void {
  const size = 0.78 + noise(variant, 1) * 0.28;
  const hue = 84 + noise(variant, 2) * 30;
  ellipse(ctx, 12 * size, 3, 32 * size, 13 * size, 'rgba(25, 35, 15, 0.3)');
  rect(ctx, -3, -26 * size, 6, 27 * size, '#5c432c', 2);
  rect(ctx, -3, -26 * size, 2, 27 * size, '#7b5d40', 1);
  // Clumps of leaves, darkest low down and lit from the upper left.
  for (let i = 0; i < 46; i++) {
    const level = i / 46;
    const angle = i * 2.4 + variant;
    const spread = 27 * size * Math.sqrt(1 - (level * 1.5 - 0.5) ** 2 * 0.8);
    const reach = spread * (0.35 + 0.65 * noise(variant, i, 3));
    const x = Math.cos(angle) * reach;
    const y = (-28 - level * 48) * size + Math.sin(angle) * reach * 0.35;
    const light = 21 + level * 17 - (x / spread) * 4 + noise(variant, i, 4) * 4;
    const white = snowy && level > 0.35 && noise(variant, i, 7) < level + 0.15;
    const leaves = white ? `hsl(205 25% ${80 + level * 14}%)` : `hsl(${hue} 34% ${light}%)`;
    circle(ctx, x, y, (11 - level * 3.5) * size, leaves);
  }
}
