import { ANGER, SHOP_WIDTH, THEFT, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomChoice, randomInt, randomRange } from '../utils';
import type { EventEmitter, Rng } from '../utils';
import type { Checkout, HelpRequest } from './Checkout';
import type { Courier, Errand } from './Courier';
import type { Customer } from './Customer';
import type { RestockRun } from './RestockRun';
import { GuardianState, HelpReason } from './types';
import type { Point, SimEvents } from './types';

/** The parts of the store a guardian can see and act on. */
export interface GuardianWorld {
  readonly map: TileMap;
  readonly events: EventEmitter<SimEvents>;
  /** Hands over the oldest unclaimed request, marking it as claimed. */
  claimHelp(): HelpRequest | null;
  /** Hands over a courier at the counter, if they have waited longer than any locked lane. */
  claimCourier(): Courier | null;
  orderCollected(courier: Courier): void;
  reportRow(customer: Customer, checkout: Checkout): void;
  staffUpset(who: string): void;
  /** Whether somebody else is there to look after the machines. */
  canWalkAway(guardian: Guardian): boolean;
  readonly hasSecurity: boolean;
  /** A restocking trip for a guardian, in stores with no cashiers to do it. */
  claimGuardianRestock(): RestockRun | null;
}

/** Roams between posts and the aisles, and goes to any self-checkout that calls for help. */
export class Guardian {
  readonly position: Point;
  state = GuardianState.Patrolling;
  request: HelpRequest | null = null;
  interventions = 0;
  run: RestockRun | null = null;
  courier: Courier | null = null;

  private path: Point[] = [];
  private timer = 0;
  private securityWait = 0;
  private errands: Errand[] = [];
  /** Extra seconds that a row added to the current job. */
  private rowSeconds = 0;
  private upset = false;

  constructor(
    readonly id: number,
    private readonly rng: Rng,
    posts: readonly Point[],
  ) {
    this.position = { ...posts[id % posts.length] };
    this.timer = randomRange(rng, ...TIMING.guardianPause);
  }

  /** True when standing or sitting where they meant to go. */
  get isSettled(): boolean {
    return this.path.length === 0;
  }

  update(dt: number, world: GuardianWorld): void {
    if (this.state === GuardianState.Patrolling) {
      const courier = world.claimCourier();
      const request = courier ? null : world.claimHelp();
      if (courier) {
        this.courier = courier;
        this.state = GuardianState.HandingOver;
        this.errands = courier.errands(world.map);
        this.startErrand(world.map);
      } else if (request) {
        this.respondTo(request, world.map);
      } else {
        this.run = world.claimGuardianRestock();
        if (this.run) {
          this.state = GuardianState.Restocking;
          this.path = [];
        }
      }
    }
    if (this.run) {
      if (this.run.update(this.position, dt, world.map)) {
        this.run = null;
        this.state = GuardianState.Patrolling;
        this.timer = 0;
      }
      return;
    }

    const arrived = followPath(this.position, this.path, TIMING.guardianSpeed * dt);
    if (!arrived) return;

    switch (this.state) {
      case GuardianState.Patrolling:
        this.timer -= dt;
        if (this.timer <= 0) this.patrol(world.map);
        break;
      case GuardianState.Responding:
        if (!this.request) break;
        this.state = GuardianState.Assisting;
        this.timer = this.request.duration;
        this.securityWait = THEFT.waitForSecurity;
        this.faceCustomer(this.request, world);
        world.events.emit('guardianArrival', {
          guardian: this.id,
          lane: this.request.checkout.lane,
        });
        break;
      case GuardianState.Assisting:
        if (this.isWaitingForSecurity(world)) {
          this.securityWait -= dt;
          break;
        }
        this.timer -= dt;
        if (this.timer <= 0) this.finishAssisting(world);
        break;
      case GuardianState.HandingOver:
        this.timer -= dt;
        if (this.timer > 0) break;
        this.errands.shift();
        if (this.errands.length > 0) {
          this.startErrand(world.map);
          break;
        }
        if (this.courier) world.orderCollected(this.courier);
        this.courier = null;
        this.state = GuardianState.Patrolling;
        break;
      case GuardianState.CoolingOff:
        this.timer -= dt;
        if (this.timer <= 0) this.state = GuardianState.Patrolling;
        break;
    }
  }

  private startErrand(map: TileMap): void {
    const { at, seconds } = this.errands[0];
    this.path = map.findPath(this.position, at) ?? [];
    this.timer = seconds;
  }

  /** Somebody who has been stuck for too long takes it out on whoever turns up. */
  private faceCustomer({ checkout }: HelpRequest, world: GuardianWorld): void {
    const customer = checkout.current;
    const row = customer?.confront();
    this.rowSeconds = row?.seconds ?? 0;
    this.timer += this.rowSeconds;
    if (!customer || !row) return;
    this.upset = row.upsetsStaff;
    world.reportRow(customer, checkout);
  }

  private isWaitingForSecurity({ hasSecurity }: GuardianWorld): boolean {
    const { request } = this;
    return (
      request?.reason === HelpReason.Suspicion &&
      hasSecurity &&
      !request.securityPresent &&
      this.securityWait > 0
    );
  }

  private respondTo(request: HelpRequest, map: TileMap): void {
    this.request = request;
    this.state = GuardianState.Responding;
    this.path = map.findPath(this.position, request.checkout.spot.assist) ?? [];
  }

  private finishAssisting(world: GuardianWorld): void {
    this.request?.checkout.resolveHelp(this.request.duration + this.rowSeconds);
    this.request = null;
    this.interventions++;
    const walksAway = this.upset && world.canWalkAway(this);
    this.upset = false;
    if (walksAway) {
      this.state = GuardianState.CoolingOff;
      this.timer = randomRange(this.rng, ...ANGER.coolOff);
      const { seat } = randomChoice(this.rng, world.map.seats);
      this.path = world.map.findPath(this.position, seat) ?? [];
      world.staffUpset('A guardian');
      return;
    }
    this.state = GuardianState.Patrolling;
    this.timer = randomRange(this.rng, ...TIMING.guardianPause);
  }

  private patrol(map: TileMap): void {
    // Mostly the checkout area, with the occasional walk along the back of the queues.
    const target =
      this.rng() < 0.8
        ? randomChoice(this.rng, map.posts)
        : { x: randomInt(this.rng, 2, SHOP_WIDTH - 3), y: LAYOUT.stagingY };
    this.path = map.findPath(this.position, target) ?? [];
    this.timer = randomRange(this.rng, ...TIMING.guardianPause);
  }
}
