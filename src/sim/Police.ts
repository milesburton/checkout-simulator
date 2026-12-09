import { POLICE, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomRange } from '../utils';
import type { Rng } from '../utils';
import type { HelpRequest } from './Checkout';
import type { Customer } from './Customer';
import type { Thief } from './Thief';
import { PoliceState, ThiefState } from './types';
import type { Point } from './types';

/** Somebody the police have come to see. */
export interface PoliceMatter {
  readonly position: Point;
  readonly rng: Rng;
  /** Where the two officers stand. */
  readonly spots: readonly Point[];
  begin(): void;
  /** Returns whoever they arrest. */
  settle(): Thief | null;
}

/** A thief whom security has caught. Always arrested. */
export function thiefMatter(thief: Thief): PoliceMatter {
  const x = Math.round(thief.position.x);
  const y = Math.round(thief.position.y) - 1;
  return {
    position: thief.position,
    rng: thief.rng,
    spots: [
      { x, y },
      { x: x + 1, y },
    ],
    begin: () => {
      thief.state = ThiefState.Questioned;
    },
    settle: () => {
      // Frees the guard who was holding them.
      thief.state = ThiefState.InCustody;
      return thief;
    },
  };
}

/** A suspect at a self-checkout. They pay for anything that was missed and are let go. */
export function suspectMatter(request: HelpRequest, customer: Customer, rng: Rng): PoliceMatter {
  const { checkout } = request;
  const { assist } = checkout.spot;
  return {
    position: customer.position,
    rng,
    spots: [assist, { x: assist.x - 1, y: assist.y }],
    begin: () => {},
    settle: () => {
      checkout.resolveHelp();
      return null;
    },
  };
}

/** The parts of the store the police can see and act on. */
export interface PoliceWorld {
  readonly clock: number;
  readonly map: TileMap;
  /** Hands over somebody who is waiting for them. */
  nextPoliceMatter(): PoliceMatter | null;
}

export interface Officer {
  readonly id: number;
  readonly position: Point;
  path: Point[];
}

/** Two officers who deal with everybody being kept for them, and take the thieves away. */
export class PoliceVisit {
  state = PoliceState.OnTheWay;
  officers: Officer[] = [];
  /** Who they are dealing with at the moment. */
  matter: PoliceMatter | null = null;
  readonly custody: Thief[] = [];
  /** Customers who have already reacted to seeing them. */
  readonly seenBy = new Set<number>();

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
        if (!arrived || !this.matter) break;
        this.state = PoliceState.Questioning;
        this.matter.begin();
        this.timer = randomRange(this.matter.rng, ...POLICE.statement);
        break;
      case PoliceState.Questioning: {
        this.timer -= dt;
        if (this.timer > 0 || !this.matter) break;
        const arrested = this.matter.settle();
        if (arrested) this.custody.push(arrested);
        this.attendNext(world);
        break;
      }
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
    this.matter = world.nextPoliceMatter();
    if (this.matter) {
      this.state = PoliceState.Entering;
      const { spots } = this.matter;
      for (const officer of this.officers) {
        officer.path =
          map.findPath(officer.position, spots[officer.id]) ??
          map.findPath(officer.position, spots[0]) ??
          [];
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
