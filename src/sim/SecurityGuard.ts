import { SHOP_WIDTH, THEFT, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomChoice, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import type { HelpRequest } from './Checkout';
import type { Thief } from './Thief';
import { SecurityState, ThiefKind, ThiefState } from './types';
import type { Point } from './types';

/** The parts of the store a security guard can see and act on. */
export interface SecurityWorld {
  readonly map: TileMap;
  /** Hands over a thief who has been noticed and whom nobody is after yet. */
  claimThief(): Thief | null;
  /** Hands over a self-checkout suspect whom security has not been sent to yet. */
  claimSuspect(): HelpRequest | null;
  thiefCaught(thief: Thief): void;
}

const CATCH_DISTANCE = 1.5;

/** Patrols, heads thieves off at the door, and backs up guardians who stop a suspect. */
export class SecurityGuard {
  readonly position: Point;
  state = SecurityState.Patrolling;
  thief: Thief | null = null;
  suspect: HelpRequest | null = null;

  get isSettled(): boolean {
    return this.path.length === 0;
  }

  private path: Point[] = [];
  private timer = 0;

  constructor(
    readonly id: number,
    private readonly rng: Rng,
  ) {
    const door = id % 2 === 0 ? LAYOUT.exit : LAYOUT.entrance;
    this.position = { x: door.x, y: door.y - 2 };
  }

  update(dt: number, world: SecurityWorld): void {
    if (this.state === SecurityState.Patrolling) this.lookForWork(world);
    const hurrying =
      this.state === SecurityState.Pursuing || this.state === SecurityState.Attending;
    const speed = hurrying ? THEFT.guardSpeed : TIMING.customerSpeed[0];
    const arrived = followPath(this.position, this.path, speed * dt);

    switch (this.state) {
      case SecurityState.Patrolling:
        if (!arrived) break;
        this.timer -= dt;
        if (this.timer <= 0) this.patrol(world.map);
        break;
      case SecurityState.Pursuing:
        this.tryToCatch(world);
        break;
      case SecurityState.Detaining:
        // Nobody else can be dealt with until the police take over.
        if (!this.thief?.needsGuarding) this.stand();
        break;
      case SecurityState.Attending:
        if (!this.suspect) break;
        if (arrived) this.suspect.securityPresent = true;
        if (this.suspect.checkout.help !== this.suspect) this.stand();
        break;
    }
  }

  private lookForWork(world: SecurityWorld): void {
    this.thief = world.claimThief();
    if (this.thief) {
      this.state = SecurityState.Pursuing;
      // Thieves are faster, so go for the door instead of chasing them round the aisles.
      const { x, y } = this.thief.door;
      this.path = world.map.findPath(this.position, { x, y: y - 1 }) ?? [];
      return;
    }
    this.suspect = world.claimSuspect();
    if (this.suspect) {
      this.state = SecurityState.Attending;
      const { x, y } = this.suspect.checkout.spot.assist;
      this.path = world.map.findPath(this.position, { x: x + 1, y }) ?? [];
    }
  }

  private tryToCatch(world: SecurityWorld): void {
    const { thief } = this;
    if (!thief || thief.state === ThiefState.Gone) {
      this.stand();
      return;
    }
    const gap = Math.hypot(thief.position.x - this.position.x, thief.position.y - this.position.y);
    if (gap > CATCH_DISTANCE) return;
    const chance = thief.kind === ThiefKind.TrolleyDash ? THEFT.catchDash : THEFT.catchShoplifter;
    if (this.rng() < chance) {
      const aside = LAYOUT.holding[this.id % LAYOUT.holding.length];
      thief.detain(aside, world.map);
      this.state = SecurityState.Detaining;
      this.path = world.map.findPath(this.position, { x: aside.x - 1, y: aside.y }) ?? [];
      world.thiefCaught(thief);
    } else {
      // They got past, and there is no catching them from behind.
      this.stand();
    }
  }

  private stand(): void {
    this.state = SecurityState.Patrolling;
    this.thief = null;
    this.suspect = null;
    this.path = [];
    this.timer = 2;
  }

  private patrol(map: TileMap): void {
    const { entrance, exit, stagingY } = LAYOUT;
    const target = randomChoice(this.rng, [
      { x: entrance.x, y: entrance.y - 2 },
      { x: exit.x, y: exit.y - 2 },
      { x: randomInt(this.rng, 10, SHOP_WIDTH - 4), y: stagingY - 1 },
      { x: randomInt(this.rng, 10, SHOP_WIDTH - 4), y: 2 },
      { x: randomInt(this.rng, 10, SHOP_WIDTH - 4), y: 9 },
    ]);
    this.path = map.findPath(this.position, target) ?? [];
    // Long enough to look round and report in on the radio.
    this.timer = randomRange(this.rng, 4, 10);
  }
}
