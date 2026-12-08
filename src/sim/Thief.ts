import { CATALOG, ECONOMICS, THEFT, TIMING } from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { followPath, randomChoice, randomInt, randomRange } from '../utils';
import type { Rng } from '../utils';
import { Category, ThiefKind, ThiefState } from './types';
import type { Point } from './types';

/** The parts of the store a thief can see and act on. */
export interface ThiefWorld {
  readonly map: TileMap;
  takeStock(shelf: Tile, wanted: number): number;
  /** Chance that taking something here is noticed. */
  chanceOfNotice(position: Point): number;
  raiseAlarm(thief: Thief): void;
}

/** Small, valuable and easy to sell on. */
const TARGETS = [Category.Alcohol, Category.Alcohol, Category.Chilled, Category.Household];

function averageCost(category: Category): number {
  const prices = CATALOG.filter((item) => item.category === category).map((item) => item.price);
  return (
    (prices.reduce((sum, price) => sum + price, 0) / prices.length) * (1 - ECONOMICS.grossMargin)
  );
}

export class Thief {
  readonly kind: ThiefKind;
  readonly position: Point = { ...LAYOUT.entrance };
  /** The door they mean to leave by. */
  readonly door: Point;
  state = ThiefState.Walking;
  noticed = false;
  /** A guard has been sent after them. */
  pursued = false;
  caught = false;
  items = 0;
  /** Cost price of what they are carrying. */
  haul = 0;

  private readonly stops: (Point & { shelf: Tile })[];
  private path: Point[] = [];
  private dwell = 0;

  constructor(
    readonly id: number,
    readonly rng: Rng,
    map: TileMap,
  ) {
    this.kind = rng() < THEFT.trolleyDashShare ? ThiefKind.TrolleyDash : ThiefKind.Shoplifter;
    this.door = rng() < 0.5 ? LAYOUT.entrance : LAYOUT.exit;
    this.stops = Array.from({ length: THEFT.stops }, () =>
      randomChoice(rng, map.browsingSpots(randomChoice(rng, TARGETS))),
    );
    this.path = map.findPath(this.position, this.stops[0]) ?? [];
  }

  /** True when running with a full trolley, which makes everybody jump out of the way. */
  get isRunning(): boolean {
    return (
      this.state === ThiefState.Escaping && (this.noticed || this.kind === ThiefKind.TrolleyDash)
    );
  }

  update(dt: number, world: ThiefWorld): void {
    const [slow, usual] = TIMING.customerSpeed;
    const walking = this.caught ? slow : usual;
    const speed = this.isRunning ? THEFT.runningSpeed : walking;
    const arrived = followPath(this.position, this.path, speed * dt);
    if (!arrived) return;
    switch (this.state) {
      case ThiefState.Walking:
        this.state = ThiefState.Taking;
        this.dwell = randomRange(this.rng, 15, 40);
        break;
      case ThiefState.Taking:
        this.dwell -= dt;
        if (this.dwell <= 0) this.take(world);
        break;
      case ThiefState.Escaping:
        this.state = ThiefState.Gone;
        break;
      case ThiefState.Detained:
        this.state = ThiefState.Held;
        break;
      default:
        break;
    }
  }

  /** Security has to stay with them. */
  get needsGuarding(): boolean {
    return this.caught && this.state !== ThiefState.InCustody && this.state !== ThiefState.Gone;
  }

  get hasArrived(): boolean {
    return this.path.length === 0;
  }

  /** Caught, and taken out of everybody's way. */
  detain(aside: Point, map: TileMap): void {
    this.caught = true;
    this.state = ThiefState.Detained;
    this.lead(aside, map);
  }

  lead(to: Point, map: TileMap): void {
    this.path = map.findPath(this.position, to) ?? [];
  }

  private take(world: ThiefWorld): void {
    const stop = this.stops.shift();
    if (stop?.shelf.category) {
      const isDash = this.kind === ThiefKind.TrolleyDash;
      const [min, max] = isDash ? THEFT.dashItems : THEFT.shoplifterItems;
      const taken = world.takeStock(stop.shelf, randomInt(this.rng, min, max));
      this.items += taken;
      this.haul += taken * averageCost(stop.shelf.category);
      if (this.rng() < world.chanceOfNotice(this.position)) this.noticed = true;
    }
    const next = this.stops[0];
    if (next && !this.noticed) {
      this.state = ThiefState.Walking;
      this.path = world.map.findPath(this.position, next) ?? [];
      return;
    }
    this.state = ThiefState.Escaping;
    this.path = world.map.findPath(this.position, this.door) ?? [];
    // Nobody misses somebody sprinting out with a full trolley.
    if (this.kind === ThiefKind.TrolleyDash) this.noticed = true;
    if (this.noticed) world.raiseAlarm(this);
  }
}
