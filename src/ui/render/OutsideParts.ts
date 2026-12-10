import { MAP_HEIGHT } from '../../data';
import { VEHICLE_LENGTH } from '../../sim/CarPark';
import type { Store } from '../../sim/Store';
import { Season, VehicleKind, Weather } from '../../sim/types';
import type { Point } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import { project } from '../../utils';
import { forecourtFixtures } from '../forecourtArt';
import { outdoorFixtures, visible } from '../groundsArt';
import type { View } from '../groundsArt';
import { noise, pick } from '../paint';
import type { Ctx } from '../paint';
import { Action, Carrying, drawPatient, drawPerson, drawShopper } from '../peopleArt';
import { forecourtClosedParts, fullSignPart } from '../trafficArt';
import { drawVehicle } from '../vehicleArt';
import { STAFF_COLOURS, UMBRELLAS, courierLook, walkerLook } from './looks';
import type { Motion } from './Motion';
import type { Drawable } from './types';

export type OutsidePart = Drawable & { behindGlass: boolean };

/** Vehicles, people and tall things outside the store. */
export class OutsideParts {
  /** Seconds of animation, which stop while paused. */
  time = 0;
  private outdoors: { season: Season; fixtures: ReturnType<typeof outdoorFixtures> } | null = null;

  constructor(
    private readonly ctx: Ctx,
    private readonly motion: Motion,
  ) {}

  /** Vehicles, people and tall things outside, from far to near. */
  parts(store: Store, view: View): OutsidePart[] {
    const { ctx } = this;
    const { carPark, config, weather } = store;
    const falling = weather.sky > 0.4 ? weather.now : weather.before;
    const wet = falling === Weather.Rain || falling === Weather.Snow;
    const bus = carPark.vehicles.find((each) => each.kind === VehicleKind.Bus && each.stopped);
    const parts: OutsidePart[] = [];
    const add = (
      at: Point,
      margin: number,
      draw: () => void,
      behindGlass = false,
      depth = at.x + at.y,
    ): void => {
      if (visible(view, project(at.x, at.y), margin)) {
        parts.push({ depth, draw, behindGlass });
      }
    };
    if (this.outdoors?.season !== config.season) {
      this.outdoors = { season: config.season, fixtures: outdoorFixtures(config.season) };
    }
    for (const fixture of this.outdoors.fixtures) {
      add(fixture, 160, () => fixture.draw(ctx));
    }
    const signs = { dry: store.forecourt.dry, limit: config.fuelLimit };
    const traffic = [...forecourtFixtures(signs), fullSignPart(carPark.turning.full)];
    if (store.forecourt.closed) traffic.push(...forecourtClosedParts());
    for (const fixture of traffic) {
      add(fixture, 300, () => fixture.draw(ctx), false, fixture.depth);
    }
    for (const marshal of carPark.turning.marshals.staff) {
      const { position, facing, waving, id } = marshal;
      const heading = Math.atan2(facing.y - position.y, facing.x - position.x);
      const pose = { ...position, heading, stride: 0, walking: false };
      const look = {
        id: id + 1700,
        top: STAFF_COLOURS.marshal,
        carrying: Carrying.Nothing,
        items: 0,
        vest: true,
        headwear: '#f47c20',
        action: waving > 0 ? Action.Waving : Action.Wand,
        time: this.time,
      };
      add(position, 60, () => drawPerson(ctx, pose, look));
    }
    for (const vehicle of carPark.vehicles) {
      const at = this.motion.smooth(vehicle, vehicle);
      add(at, 260, () => {
        drawVehicle(ctx, vehicle, at, this.time);
        const isRidden = vehicle.legs.length > 0 && vehicle.owner !== null;
        const { kind } = vehicle;
        const { heading } = at;
        if (!isRidden || (kind !== VehicleKind.Moped && kind !== VehicleKind.Bicycle)) return;
        ctx.save();
        ctx.translate(0, -8);
        const pose = {
          x: at.x - Math.cos(heading) * 0.25,
          y: at.y - Math.sin(heading) * 0.25,
          heading,
          stride: 0,
          walking: false,
        };
        drawPerson(ctx, pose, { ...courierLook(vehicle.owner ?? 0, false), seated: true });
        ctx.restore();
      });
    }
    for (const walker of carPark.walkers) {
      const pose = this.motion.pose(walker, walker.position, null);
      const look = walkerLook(walker, config.seed);
      if (walker.isPatient) {
        add(walker.position, 60, () => drawPatient(ctx, pose, look, true));
        continue;
      }
      look.time = this.time;
      // Waiting for a bus or a lift, or loading the boot.
      look.action = walker.steps.length > 0 ? Action.Reaching : Action.Phone;
      if (
        wet &&
        look.carrying !== Carrying.Trolley &&
        !look.backpack &&
        noise(walker.id, 8) > 0.35
      ) {
        look.umbrella = pick(UMBRELLAS, noise(walker.id, 9));
      }
      const nearDoor = [LAYOUT.entrance, LAYOUT.exit].some(
        (door) => Math.abs(door.x + 1 - walker.position.x) < 2.5,
      );
      const behindGlass = nearDoor && walker.position.y < MAP_HEIGHT + 1.5;
      // Buses are too long to go by how near their middle is: people at the door are behind them.
      const { x, y } = walker.position;
      const isBeside = bus && y < bus.y && Math.abs(x - bus.x) < VEHICLE_LENGTH[bus.kind] / 2 + 0.5;
      const depth = isBeside ? Math.min(x + y, bus.x + bus.y - 0.01) : x + y;
      add(walker.position, 60, () => drawShopper(ctx, pose, look), behindGlass, depth);
    }
    return parts.sort((a, b) => a.depth - b.depth);
  }
}
