import { MAP_HEIGHT, MAP_WIDTH } from '../data';
import { Weather } from '../sim/types';
import type { Camera, Viewport } from '../sim/types';
import { project, worldToScreen } from '../utils';
import { circle, line, noise, rect } from './paint';
import type { Ctx } from './paint';
import { WALL_HEIGHT } from './storeArt';

const TINTS: Partial<Record<Weather, string>> = {
  [Weather.Rain]: 'rgba(40, 55, 75, 0.2)',
  [Weather.Snow]: 'rgba(205, 220, 240, 0.12)',
  [Weather.Cold]: 'rgba(120, 160, 215, 0.14)',
  [Weather.Hot]: 'rgba(255, 170, 50, 0.13)',
};

/**
 * Falling rain or snow and a change of light, in screen pixels. Leaves out the store, which has a
 * roof even though it is not drawn. `strength` is from 0 to 1. `time` is in seconds and stands still while paused.
 */
export function drawWeather(
  ctx: Ctx,
  weather: Weather,
  strength: number,
  camera: Camera,
  viewport: Viewport,
  time: number,
): void {
  const tint = TINTS[weather];
  if (!tint || strength === 0) return;
  const { width, height } = viewport;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  [
    project(0, 0, WALL_HEIGHT),
    project(MAP_WIDTH, 0, WALL_HEIGHT),
    project(MAP_WIDTH, 0),
    project(MAP_WIDTH, MAP_HEIGHT),
    project(0, MAP_HEIGHT),
    project(0, MAP_HEIGHT, WALL_HEIGHT),
  ].forEach((corner, i) => {
    const { x, y } = worldToScreen(corner, camera, viewport);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.clip('evenodd');
  ctx.globalAlpha = strength;
  rect(ctx, 0, 0, width, height, tint);

  const wrap = (value: number, size: number): number => ((value % size) + size) % size;
  const count = Math.round((width * height * strength) / 3200);
  for (let i = 0; i < count; i++) {
    const depth = 0.5 + noise(i, 3) * 0.5;
    if (weather === Weather.Rain) {
      const x = wrap(noise(i, 1) * width - time * 150 * depth, width);
      const y = wrap(noise(i, 2) * height + time * 900 * depth, height);
      line(ctx, [x, y, x - 3 * depth, y + 18 * depth], 'rgba(205, 222, 240, 0.45)', 1);
    } else if (weather === Weather.Snow) {
      const drift = Math.sin(time * 0.8 + i) * 14;
      const x = wrap(noise(i, 1) * width + drift - time * 12, width);
      const y = wrap(noise(i, 2) * height + time * 60 * depth, height);
      circle(ctx, x, y, 2.4 * depth, 'rgba(255, 255, 255, 0.9)');
    }
  }
  ctx.restore();
}
