import { ANGER, SHOP_WIDTH, THEFT, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomChoice, randomInt, randomRange } from '../utils';
import type { EventEmitter, Rng } from '../utils';
import type { Checkout, HelpRequest } from './Checkout';
import type { Courier, Errand } from './Courier';
import type { Customer } from './Customer';
import type { StaffJob } from './jobs';
import { GuardianJob, GuardianState, HelpReason } from './types';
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
  /** A self-checkout that nobody is using, if there is one. */
  findFreeMachine(rng: Rng): Checkout | null;
  /** Somebody browsing who would be glad of help. */
  findShopper(rng: Rng): Customer | null;
  /** Calls the police to a suspect if need be. Security then keeps them at the machine. */
  callPoliceTo(request: HelpRequest): boolean;
  /**
   * Shopping somebody left behind, or a restocking trip in stores with no cashiers to do it, while
   * another guardian stays with the machines.
   */
  claimGuardianJob(): StaffJob | null;
}

/** Roams between posts and the aisles, and goes to any self-checkout that calls for help. */
export class Guardian {
  readonly position: Point;
  state = GuardianState.Patrolling;
  request: HelpRequest | null = null;
  interventions = 0;
  run: StaffJob | null = null;
  courier: Courier | null = null;
  job = GuardianJob.Walking;
  /** What they are looking at while they do it. */
  focus: Point | null = null;

  private shopper: Customer | null = null;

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

  /** Taken ill or gone home ill: either way, off for the rest of the day. */
  get isIll(): boolean {
    return this.state === GuardianState.Unwell || this.state === GuardianState.OffSick;
  }

  /** Whether they could drop what they are doing: patrolling, with no job in hand. */
  get isFree(): boolean {
    return this.state === GuardianState.Patrolling && !this.run;
  }

  /** Taken ill while patrolling. Off for the rest of the day. */
  fallIll(): void {
    this.state = GuardianState.Unwell;
    this.path = [];
    this.shopper = null;
    this.focus = null;
  }

  /** Goes to `spot` beside somebody who has been taken ill, and stays with them. */
  giveFirstAid(spot: Point, patient: Point, map: TileMap): void {
    this.state = GuardianState.FirstAid;
    this.shopper = null;
    this.focus = patient;
    this.path = map.findPath(this.position, spot) ?? [];
  }

  /** The paramedics have taken over. */
  endFirstAid(): void {
    this.state = GuardianState.Patrolling;
    this.focus = null;
    this.timer = 0;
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
        this.run = world.claimGuardianJob();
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
        if (this.timer <= 0) {
          this.shopper?.shownTheWay();
          this.findJob(world);
        }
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
    const { request } = this;
    if (request && !world.callPoliceTo(request)) {
      request.checkout.resolveHelp(request.duration + this.rowSeconds);
    }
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

  /** Nobody stands about: there is always a machine to clean, a shelf to tidy or somebody to help. */
  private findJob(world: GuardianWorld): void {
    const { map } = world;
    this.shopper = null;
    this.focus = null;
    const roll = this.rng();
    const machine = roll < 0.45 ? world.findFreeMachine(this.rng) : null;
    const shopper = roll >= 0.45 && roll < 0.75 ? world.findShopper(this.rng) : null;
    let target: Point;
    if (machine) {
      this.job = GuardianJob.Cleaning;
      this.focus = machine.spot.machine;
      target = machine.spot.assist;
    } else if (shopper) {
      this.job = GuardianJob.Helping;
      this.shopper = shopper;
      this.focus = shopper.position;
      target = map.besidePoint(shopper.position);
    } else if (roll < 0.9) {
      const shelf = randomChoice(this.rng, map.shelves);
      this.job = GuardianJob.Tidying;
      this.focus = shelf;
      target = map.besideShelf(shelf)[0];
    } else {
      this.job = GuardianJob.Walking;
      target =
        this.rng() < 0.6
          ? randomChoice(this.rng, map.posts)
          : { x: randomInt(this.rng, 2, SHOP_WIDTH - 3), y: LAYOUT.stagingY };
    }
    this.path = map.findPath(this.position, target) ?? [];
    const [min, max] = this.job === GuardianJob.Walking ? TIMING.guardianPause : TIMING.guardianJob;
    this.timer = randomRange(this.rng, min, max);
  }
}
