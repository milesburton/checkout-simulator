import { STEP_SECONDS, TILE_SIZE } from '../data';
import type { Store } from '../sim/Store';
import { CustomerState, Season, WarehouseState, Weather } from '../sim/types';
import type { Viewport } from '../sim/types';
import type { TileMap } from '../tileMap';
import { screenToWorld } from '../utils';
import { paintFloor } from './floorArt';
import { drawGrounds } from './groundsArt';
import type { View } from './groundsArt';
import { onTop } from './iso';
import type { Ctx } from './paint';
import { drawLeftBehind, drawWetFloor, drawWetFloorSign } from './peopleArt';
import { checkoutParts, gatePart, orderBagParts } from './render/fixtureParts';
import { drawBanner, drawIncidentSigns, drawPowerCut, tapeParts } from './render/incidentArt';
import { SANTA } from './render/looks';
import { Motion } from './render/Motion';
import { drawFairyLights, drawGuardianMarkings, drawSigns, drawThoughts } from './render/overlays';
import { OutsideParts } from './render/OutsideParts';
import { PeopleParts } from './render/PeopleParts';
import type { Drawable } from './render/types';
import { Fixtures, drawBackWalls, drawFrontWalls } from './storeArt';
import { drawWeather } from './weatherArt';

export { customerSpot } from './render/facing';
export { LANE_NAMES, PROFILE_COLOURS, STAFF_COLOURS } from './render/looks';

/**
 * Draws the store in an isometric view. Anything that can overlap is drawn from far to near: the
 * parts of each kind of thing are made in render/, and put in order here.
 */
export class Renderer {
  private scenery: { map: TileMap; floor: HTMLCanvasElement; fixtures: Fixtures } | null = null;
  private readonly motion = new Motion();
  private readonly people: PeopleParts;
  private readonly outside: OutsideParts;

  /** The surroundings, in the current weather and in whatever it is replacing. */
  private readonly backdrops = new Map<Weather, { ctx: Ctx; key: string; map: TileMap }>();

  constructor(private readonly ctx: Ctx) {
    this.people = new PeopleParts(ctx, this.motion);
    this.outside = new OutsideParts(ctx, this.motion);
  }

  /**
   * `time` is in seconds. It drives the weather and the lights, and stops while paused. `speed` is
   * how fast the simulation runs: when it is slow there are several frames to each tick.
   */
  draw(store: Store, viewport: Viewport, pixelRatio: number, time: number, speed: number): void {
    const { ctx } = this;
    const { people, outside } = this;
    people.time = time;
    outside.time = time;
    const framesPerTick = (STEP_SECONDS * 60) / speed;
    this.motion.frame(
      Math.round(store.clock / STEP_SECONDS),
      framesPerTick > 1 ? Math.min(1, store.sinceTick / STEP_SECONDS) : 1,
    );
    const { camera, map } = store;
    if (this.scenery?.map !== map) {
      this.scenery = { map, floor: paintFloor(map), fixtures: new Fixtures(map) };
    }
    const { floor, fixtures } = this.scenery;
    const { x: left, y: top } = screenToWorld({ x: 0, y: 0 }, camera, viewport);
    const view: View = {
      left,
      top,
      right: left + viewport.width / camera.zoom,
      bottom: top + viewport.height / camera.zoom,
    };
    const lookThroughCamera = (target: Ctx): void => {
      target.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      target.translate(viewport.width / 2, viewport.height / 2);
      target.scale(camera.zoom, camera.zoom);
      target.translate(-camera.x, -camera.y);
      target.imageSmoothingQuality = 'high';
    };

    // The surroundings only change when the camera does, so they are kept between frames.
    const { canvas } = ctx;
    const key = [camera.x, camera.y, camera.zoom, canvas.width, canvas.height].join();
    const { weather } = store;
    const backdropIn = (kind: Weather): HTMLCanvasElement => {
      const kept = this.backdrops.get(kind);
      if (kept?.key === key && kept.map === map) return kept.ctx.canvas;
      const target = kept?.ctx ?? document.createElement('canvas').getContext('2d');
      if (!target) throw new Error('Canvas 2D is not available');
      this.backdrops.set(kind, { ctx: target, key, map });
      target.canvas.width = canvas.width;
      target.canvas.height = canvas.height;
      lookThroughCamera(target);
      drawGrounds(target, view, kind);
      onTop(target, 0, 0, 0, () =>
        target.drawImage(floor, 0, 0, map.width * TILE_SIZE, map.height * TILE_SIZE),
      );
      drawBackWalls(target, map);
      return target.canvas;
    };
    for (const kind of this.backdrops.keys()) {
      const isNeeded = kind === weather.now || (kind === weather.before && weather.ground < 1);
      if (!isNeeded) this.backdrops.delete(kind);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (weather.ground < 1) ctx.drawImage(backdropIn(weather.before), 0, 0);
    ctx.globalAlpha = weather.ground;
    ctx.drawImage(backdropIn(weather.now), 0, 0);
    ctx.globalAlpha = 1;
    lookThroughCamera(ctx);

    people.staffHat = store.config.season === Season.Christmas ? SANTA : {};
    const outdoors = outside.parts(store, view);
    for (const part of outdoors) if (part.behindGlass) part.draw();
    fixtures.refresh();
    const wetPatches = [
      ...store.spills.map((spill) => ({ ...spill, spilt: true })),
      ...store.warehouseWorkers
        .filter((each) => each.state === WarehouseState.Cleaning && each.isSettled)
        .map(({ position }) => ({ ...position, spilt: false })),
    ].map(({ x, y, spilt }) => ({ x: x + 0.5, y: y + 0.5, spilt }));
    for (const patch of wetPatches) drawWetFloor(ctx, patch, patch.spilt);
    // Anybody taken ill is drawn with the paramedics, and staff off sick have gone home.
    const guardians = store.guardians.filter((guardian) => !guardian.isIll);
    for (const guardian of guardians) drawGuardianMarkings(ctx, guardian);
    const { call } = store.medical;

    const moving: Drawable[] = [
      ...store.checkouts.flatMap((checkout) => checkoutParts(ctx, checkout)),
      ...store.customers
        .filter(({ state }) => state !== CustomerState.Unwell)
        .map((customer) => people.customer(map, customer)),
      ...guardians.map((guardian) => people.guardian(guardian)),
      ...store.cashiers.filter((each) => !each.isIll).map((cashier) => people.cashier(cashier)),
      ...(call ? people.ambulance(call) : []),
      ...store.goBacks.map(({ id, position, items, trolley }) => {
        const spot = { x: position.x + 0.5, y: position.y + 0.5 };
        return {
          depth: spot.x + spot.y,
          draw: () => drawLeftBehind(ctx, spot, { id, items: items.length, trolley }),
        };
      }),
      ...store.securityGuards.map((guard) => people.security(guard)),
      ...(store.police ? people.police(store.police) : []),
      ...store.thieves.map((thief) => people.thief(thief)),
      ...store.couriers.map((courier) => people.courier(courier)),
      ...store.warehouseWorkers.map((worker) => people.warehouse(worker)),
      ...store.orderStaff.map((member) => people.orderStaff(member)),
      ...orderBagParts(ctx, store),
      ...wetPatches.map(({ x, y }) => {
        const sign = { x: x + 0.3, y: y - 0.35 };
        return { depth: sign.x + sign.y, draw: () => drawWetFloorSign(ctx, sign) };
      }),
      ...gatePart(ctx, store),
      ...tapeParts(ctx, store),
    ].sort((a, b) => a.depth - b.depth);
    let next = 0;
    for (const fixture of fixtures.placed) {
      while (next < moving.length && moving[next].depth < fixture.depth) moving[next++].draw();
      const onScreen =
        fixture.x > view.left - 30 &&
        fixture.x < view.right + 30 &&
        fixture.y > view.top - 30 &&
        fixture.y < view.bottom + 65;
      if (onScreen) fixtures.draw(ctx, fixture);
    }
    while (next < moving.length) moving[next++].draw();

    drawFrontWalls(ctx, map);
    drawPowerCut(ctx, store);
    if (store.config.season === Season.Christmas) drawFairyLights(ctx, time);
    for (const part of outdoors) if (!part.behindGlass) part.draw();

    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (weather.sky < 1) {
      drawWeather(ctx, weather.before, 1 - weather.sky, camera, viewport, time);
    }
    drawWeather(ctx, weather.now, weather.sky, camera, viewport, time);
    lookThroughCamera(ctx);
    drawSigns(ctx, store);
    drawIncidentSigns(ctx, store);
    drawThoughts(ctx, store);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    drawBanner(ctx, store, viewport);
  }
}
