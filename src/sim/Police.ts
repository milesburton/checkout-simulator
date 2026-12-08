import { POLICE, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomRange } from '../utils';
import type { Thief } from './Thief';
import { PoliceState, ThiefState } from './types';
import type { Point } from './types';

/** The parts of the store the police can see and act on. */
export interface PoliceWorld {
  readonly clock: number;
  readonly map: TileMap;
  /** A thief whom security is holding and nobody has dealt with yet. */
  heldThief(): Thief | null;
}

export interface Officer {
  readonly id: number;
  readonly position: Point;
  path: Point[];
}

/** Two officers who come for whoever security is holding, and take them away. */
export class PoliceVisit {
  state = PoliceState.OnTheWay;
  officers: Officer[] = [];
  /** Who they are dealing with at the moment. */
  thief: Thief | null = null;
  readonly custody: Thief[] = [];

  private timer = 0;

  constructor(readonly arrivesAt: number) {}

  update(dt: number, world: PoliceWorld): void {
    const leaving = this.state === PoliceState.Leaving;
    const speed = leaving ? TIMING.customerSpeed[0] : POLICE.speed;
    const arrived = this.officers
      .map(({ position, path }) => followPath(position, path, speed * dt))
      .every(Boolean);
    switch (this.state) {
      case PoliceState.OnTheWay:
        if (world.clock < this.arrivesAt) break;
        this.officers = [0, 1].map((id) => ({
          id,
          position: { x: LAYOUT.exit.x + id, y: LAYOUT.exit.y },
          path: [],
        }));
        this.attendNext(world);
        break;
      case PoliceState.Entering:
        if (!arrived || !this.thief) break;
        this.state = PoliceState.Questioning;
        this.thief.state = ThiefState.Questioned;
        this.timer = randomRange(this.thief.rng, ...POLICE.statement);
        break;
      case PoliceState.Questioning:
        this.timer -= dt;
        if (this.timer > 0 || !this.thief) break;
        // Frees the guard who was holding them.
        this.thief.state = ThiefState.InCustody;
        this.custody.push(this.thief);
        this.attendNext(world);
        break;
      case PoliceState.Leaving:
        if (!arrived || this.custody.some((thief) => !thief.hasArrived)) break;
        for (const thief of this.custody) thief.state = ThiefState.Gone;
        this.state = PoliceState.Gone;
        break;
      case PoliceState.Gone:
        break;
    }
  }

  private attendNext(world: PoliceWorld): void {
    const { map } = world;
    this.thief = world.heldThief();
    if (this.thief) {
      this.state = PoliceState.Entering;
      const { x, y } = this.thief.position;
      for (const officer of this.officers) {
        const target = { x: Math.round(x) + officer.id, y: Math.round(y) - 1 };
        officer.path = map.findPath(officer.position, target) ?? [];
      }
      return;
    }
    this.state = PoliceState.Leaving;
    const { exit } = LAYOUT;
    for (const officer of this.officers) {
      const door = { x: exit.x + officer.id, y: exit.y };
      officer.path = map.findPath(officer.position, door) ?? [];
    }
    for (const thief of this.custody) thief.lead(exit, map);
  }
}
