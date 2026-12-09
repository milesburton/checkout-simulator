import {
  ALARM,
  ANGER,
  CATALOG,
  ECONOMICS,
  ERRORS,
  MOBILITY,
  MOOD,
  PACE,
  PANIC,
  PROFILES,
  QUEUE,
  SHOP_WIDTH,
  THEFT,
} from '../data';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import {
  clamp,
  createRng,
  followPath,
  randomChoice,
  randomInt,
  randomRange,
  weightedChoice,
} from '../utils';
import type { Rng } from '../utils';
import type { Checkout } from './Checkout';
import { conditionsFor } from './conditions';
import type { Conditions } from './conditions';
import {
  Category,
  CheckoutKind,
  CustomerProfile,
  CustomerState,
  Mobility,
  ScanOutcome,
  Season,
  WalkOut,
  Weather,
} from './types';
import type { CatalogItem, CustomerMetrics, Point } from './types';

/** The parts of the store a customer can see and act on. */
export interface CustomerWorld {
  readonly map: TileMap;
  readonly clock: number;
  chooseCheckout(customer: Customer): Checkout;
  /** Takes up to `wanted` items off a shelf or its neighbours. Returns how many there were. */
  takeStock(shelf: Tile, wanted: number): number;
  /** Told about the retail value of anything that had sold out. */
  reportMissing(value: number): void;
  /** Walking speed here as a share of normal: below 1 near an obstruction. */
  speedAt(position: Point): number;
  /** Another open queue that looks at least a little quicker than `remaining` seconds, if any. */
  quickerLane(customer: Customer, remaining: number): Checkout | null;
  /** Told when somebody walks out, before they set off, so their shopping can be left behind. */
  walkedOut(customer: Customer, why: WalkOut): void;
}

interface Stop {
  position: Point & { shelf: Tile };
  dwellSeconds: number;
  items: CatalogItem[];
}

export interface CustomerOptions {
  id: number;
  seed: number;
  map: TileMap;
  enteredAt: number;
  /** Leave out to pick one at random using the profile weights. */
  profile?: CustomerProfile;
  /** Leave out for fine weather at a normal time of year. */
  conditions?: Conditions;
  /** How empty the toilet roll shelves are, 0 to 1. Only matters while people are panicking. */
  scarcity?: number;
  /** Seconds they were stuck in traffic or looking for a space. */
  delay?: number;
  /** Leave out to pick at random using the mobility weights. */
  mobility?: Mobility;
}

/** What happens when somebody cannot manage a self-checkout. */
export enum Struggle {
  /** They wait for a member of staff. */
  Help = 'help',
  /** They give up and go to a till. */
  Till = 'till',
}

const ORDINARY = conditionsFor({ weather: Weather.Fine, season: Season.Normal });

/** The generator behind everything one customer does. */
function customerRng(seed: number, id: number): Rng {
  return createRng(seed ^ Math.imul(id, 0x9e3779b1));
}

function pickProfile(rng: Rng, conditions: Conditions): CustomerProfile {
  return weightedChoice(
    rng,
    Object.values(CustomerProfile).map(
      (profile) => [profile, PROFILES[profile].weight * conditions.profiles[profile]] as const,
    ),
  );
}

function fillBasket(rng: Rng, profile: CustomerProfile, conditions: Conditions): CatalogItem[] {
  const spec = PROFILES[profile];
  const everyday = CATALOG.filter((item) => spec.categories.includes(item.category)).map(
    (item) => [item, conditions.demand[item.category]] as const,
  );
  const alcohol = CATALOG.filter((item) => item.ageRestricted);
  const size = Math.max(
    1,
    Math.round(randomInt(rng, spec.minItems, spec.maxItems) * conditions.basketSize),
  );
  const basket = Array.from({ length: size }, () => weightedChoice(rng, everyday));
  if (rng() < spec.alcoholChance * conditions.alcohol) {
    const bottles = randomInt(rng, 1, Math.min(2, size));
    for (let i = 0; i < bottles; i++) basket[i] = randomChoice(rng, alcohol);
  }
  return basket;
}

/** Separate from everything else about a customer, so adding it changed nobody's shopping. */
function mobilityRng(seed: number, id: number): Rng {
  return customerRng(seed ^ 0x51ed270b, id);
}

function pickMobility(rng: Rng): Mobility {
  return weightedChoice(
    rng,
    Object.values(Mobility).map((mobility) => [mobility, MOBILITY[mobility].weight] as const),
  );
}

/** How the customer with this id gets about, known before they arrive. */
export function mobilityOf(seed: number, id: number): Mobility {
  return pickMobility(mobilityRng(seed, id));
}

/** What kind of customer will arrive with this id, known before they do. */
export function profileOf(seed: number, id: number, conditions: Conditions): CustomerProfile {
  return pickProfile(customerRng(seed, id), conditions);
}

export class Customer {
  readonly id: number;
  readonly profile: CustomerProfile;
  readonly mobility: Mobility;
  /** What they mean to buy. Anything that turns out to be sold out is dropped. */
  readonly basket: CatalogItem[];
  readonly patience: number;
  /** Walking speed when nothing slows them down or hurries them up. */
  private readonly usualSpeed: number;
  readonly enteredAt: number;
  /**
   * Every customer owns a generator derived from the run's seed and their id, so the same people
   * with the same baskets arrive whatever the checkout mix is. That keeps comparisons fair.
   */
  readonly rng: Rng;
  readonly conditions: Conditions;

  readonly position: Point = { ...LAYOUT.entrance };
  state = CustomerState.WalkingToShelf;
  checkout: Checkout | null = null;
  itemsPicked = 0;
  itemsScanned = 0;
  queueSeconds = 0;
  ageVerified = false;
  /** Whether they were stopped as a suspected thief, and if so whether they had missed an item. */
  suspected = false;
  wasGuilty = false;

  /** Set once a self-checkout has beaten them: from then on they only use tills. */
  tillsOnly = false;
  /** Whether they have already found out if they can manage a self-checkout. */
  private triedSelf = false;
  private readonly accessRng: Rng;
  /** Their mood on arrival, and what has cheered them up since. */
  private readonly moodAtStart: number;
  private cheer = 0;

  /** Builds up while they are kept waiting. */
  irritation = 0;
  angry = false;
  /** Seconds left of a row with a member of staff. */
  rowing = 0;

  grossRevenue = 0;
  laborCost = 0;
  guardianCost = 0;
  shrinkageCost = 0;
  abandoned = false;
  /** Why they left without paying, if they did. */
  walkedOutWhy: WalkOut | null = null;
  /** What is in their basket or trolley so far. */
  readonly picked: CatalogItem[] = [];
  /** Times they have moved to a quicker queue. */
  switches = 0;

  /** Separate, so that tempers do not change what else happens to somebody. */
  private readonly temperRng: Rng;
  /** Likewise for hoarding, and for whatever happens when the police turn up. */
  private readonly nervesRng: Rng;
  private readonly limit: number;
  private path: Point[] = [];
  private readonly stops: Stop[];
  /** Retail value of items that went unscanned. */
  private unpaid = 0;
  private suspicionRolled = false;
  private dwellLeft = 0;
  private leftAt: number | null = null;
  /** How far out their own guess at a queue's wait is. */
  private readonly misjudge: number;
  private lookIn = 0;
  /** Seconds since the queue last moved up, and where they were in it then. */
  private stalled = 0;
  private lastPlace = -1;
  /** Set while crossing to another queue, so they walk round the checkouts. */
  private crossing = false;

  constructor({
    id,
    seed,
    map,
    enteredAt,
    profile,
    conditions = ORDINARY,
    scarcity = 0,
    delay = 0,
    mobility,
  }: CustomerOptions) {
    this.conditions = conditions;
    this.id = id;
    this.enteredAt = enteredAt;
    this.rng = customerRng(seed, id);
    this.temperRng = customerRng(~seed, id);
    this.nervesRng = customerRng(seed ^ 0x3c6ef372, id);
    this.accessRng = mobilityRng(seed, id);
    this.mobility = mobility ?? pickMobility(this.accessRng);
    this.moodAtStart = randomRange(customerRng(seed ^ 0x2545f491, id), ...MOOD.start);
    this.misjudge = randomRange(customerRng(seed ^ 0x6a09e667, id), ...QUEUE.misjudge);
    this.irritation = delay * ANGER.perSecondInTraffic;
    this.limit = randomRange(this.temperRng, ...ANGER.limit) * conditions.tolerance;
    this.profile = profile ?? pickProfile(this.rng, conditions);
    this.basket = fillBasket(this.rng, this.profile, conditions);
    if (conditions.panic) this.joinPanic(scarcity);
    if (conditions.rationed) this.ration();
    this.usualSpeed =
      randomRange(this.rng, ...PROFILES[this.profile].speed) *
      conditions.hurry *
      MOBILITY[this.mobility].pace;
    this.patience = randomRange(this.rng, ...PROFILES[this.profile].patience);
    this.stops = this.planStops(map);
    this.headToNextStop(map);
  }

  /** Changes as they go: a filling trolley slows them down, and running out of patience does not. */
  get speed(): number {
    const load = this.profile === CustomerProfile.Bulk ? this.itemsPicked / PACE.trolleyItems : 0;
    const fedUp = Math.min(1, this.irritation / this.limit);
    return this.usualSpeed * (1 - PACE.fullTrolley * Math.min(1, load)) * (1 + PACE.fedUp * fedUp);
  }

  /** How they feel now, from 0 (furious) to 100. */
  get mood(): number {
    if (this.angry) return 0;
    const strain = (100 * this.irritation) / this.limit;
    return clamp(this.moodAtStart + this.cheer - strain, 0, 100);
  }

  /** Whether, if they left now, they would shop somewhere else next time. */
  get wontReturn(): boolean {
    const accused = this.suspected && !this.wasGuilty;
    return this.angry || accused || this.mood < MOOD.wontReturnBelow;
  }

  /**
   * Seconds of queuing they will put up with: their patience, less if they are in a bad mood, and
   * more for each item they would be walking away from.
   */
  get tolerance(): number {
    const [low, high] = QUEUE.moodScale;
    const invested = Math.min(QUEUE.investedMost, this.picked.length * QUEUE.perItem);
    return this.patience * (low + ((high - low) * this.mood) / 100) + invested;
  }

  /** How long a queue looks to them: their own guess, made worse by every person in it. */
  perceivedWait(wait: number, ahead: number): number {
    return wait * this.misjudge + ahead * QUEUE.perPersonAhead;
  }

  /** Whether they think a queue is worth joining. `share` is how much of their tolerance they allow. */
  wouldJoin(wait: number, ahead: number, share: number = QUEUE.balkAt): boolean {
    return this.perceivedWait(wait, ahead) <= this.tolerance * share;
  }

  /**
   * Quick-trip shoppers look at the checkouts as they come in, and turn round if the queues look too
   * long to bother. Returns true if they do.
   */
  glanceFromDoor(wait: number, ahead: number, world: CustomerWorld): boolean {
    const quickTrip = (QUEUE.glanceFromDoor as readonly CustomerProfile[]).includes(this.profile);
    if (!quickTrip || this.wouldJoin(wait, ahead, QUEUE.doorGlance)) return false;
    this.stops.length = 0;
    this.walkOut(world, WalkOut.TurnedRound);
    return true;
  }

  get shrinkage(): boolean {
    return this.shrinkageCost > 0;
  }

  get hasAgeRestrictedItems(): boolean {
    return this.basket.some((item) => item.ageRestricted);
  }

  /** True when standing still at the place they were walking to. */
  get hasArrived(): boolean {
    return this.path.length === 0;
  }

  get itemsLeft(): number {
    return this.basket.length - this.itemsScanned;
  }

  update(dt: number, world: CustomerWorld): void {
    // Most people are standing still, so this saves a lot of work.
    const arrived =
      this.path.length === 0 ||
      followPath(this.position, this.path, this.speed * world.speedAt(this.position) * dt);
    this.rowing = Math.max(0, this.rowing - dt);
    switch (this.state) {
      case CustomerState.WalkingToShelf:
        if (arrived) {
          this.dwellLeft = this.stops[0]?.dwellSeconds ?? 0;
          this.state = CustomerState.Browsing;
        }
        break;
      case CustomerState.Browsing:
        this.dwellLeft -= dt;
        if (this.dwellLeft <= 0) {
          this.pickItems(world);
          this.headToNextStop(world.map);
        }
        break;
      case CustomerState.WalkingToCheckout:
        if (arrived) {
          const checkout = world.chooseCheckout(this);
          // Somebody coming from a self-checkout they could not use has already committed.
          const fresh = !this.tillsOnly;
          if (fresh && !this.wouldJoin(checkout.line.estimateWait(), checkout.queue.length)) {
            this.walkOut(world, WalkOut.Balked);
            break;
          }
          this.checkout = checkout;
          this.checkout.join(this);
          this.state = CustomerState.Queuing;
          this.lookIn = QUEUE.lookEvery;
          this.moveUpQueue();
        }
        break;
      case CustomerState.Queuing:
        this.queueSeconds += dt;
        this.irritation += dt * ANGER.perSecondQueuing;
        if (this.crossing && arrived) this.crossing = false;
        this.moveUpQueue();
        this.lookIn -= dt;
        if (this.lookIn <= 0) {
          this.lookIn = QUEUE.lookEvery;
          this.reconsider(world);
        }
        break;
      case CustomerState.AwaitingHelp:
        this.irritation += dt * ANGER.perSecondStuck;
        break;
      case CustomerState.Leaving:
        if (arrived) {
          this.state = CustomerState.Gone;
          this.leftAt = world.clock;
        }
        break;
      default:
        // Scanning and payment are driven by the checkout.
        break;
    }
  }

  /** How much longer than usual each item takes them at this kind of checkout. */
  scanPace(kind: CheckoutKind): number {
    return kind === CheckoutKind.Self ? MOBILITY[this.mobility].selfScan : 1;
  }

  /**
   * Called when they first try a self-checkout. Returns null if they can manage it. Otherwise they
   * either wait for staff or, if `canSwitch` (a till is open), may give up and go to one instead.
   */
  trySelfCheckout(canSwitch: boolean): Struggle | null {
    if (this.triedSelf) return null;
    this.triedSelf = true;
    const { struggles, givesUp } = MOBILITY[this.mobility];
    if (this.accessRng() >= struggles) return null;
    this.irritation += ANGER.shutOut;
    return canSwitch && this.accessRng() < givesUp ? Struggle.Till : Struggle.Help;
  }

  /** Walks away from a self-checkout they could not use, to queue at a till. */
  goToTill(map: TileMap, staging: Point): void {
    this.tillsOnly = true;
    this.checkout = null;
    this.state = CustomerState.WalkingToCheckout;
    this.path = map.findPath(this.position, staging) ?? [];
  }

  /** Called by the checkout when this customer reaches the front and the lane is free. */
  beginService(checkout: Checkout): void {
    // With a shared queue, only now is it known which machine they get.
    this.checkout = checkout;
    this.state = CustomerState.Scanning;
    if (this.queueSeconds < MOOD.quickWithin && !this.tillsOnly) this.cheer += MOOD.quickService;
    this.path = [...checkout.spot.approach];
  }

  /**
   * Called when a member of staff turns to them. If they have had enough, returns how long the row
   * lasts and whether it upsets the member of staff. Nobody does this twice.
   */
  confront(): { seconds: number; upsetsStaff: boolean } | null {
    if (this.suspected && !this.wasGuilty && !this.angry) {
      this.irritation += ANGER.wronglySuspected;
    }
    if (this.angry || this.irritation < this.limit) return null;
    this.angry = true;
    this.rowing = randomRange(this.temperRng, ...ANGER.row);
    return { seconds: this.rowing, upsetsStaff: this.temperRng() < ANGER.staffUpset };
  }

  /** A member of staff pointed them to what they were looking for. */
  shownTheWay(): void {
    this.cheer += MOOD.shownTheWay;
    if (this.state === CustomerState.Browsing) this.dwellLeft = Math.min(this.dwellLeft, 5);
  }

  /** Whether the police are called about them, having been stopped at a self-checkout. */
  needsPolice(): boolean {
    return this.nervesRng() < (this.wasGuilty ? THEFT.policeIfGuilty : THEFT.policeIfInnocent);
  }

  /**
   * Sees the police at work. Some walk straight out, and some skip the rest of their list. Returns
   * the retail value of what they now will not buy. Anybody already paying carries on.
   */
  takeFright(map: TileMap): { left: boolean; lost: number } | null {
    const shopping =
      this.state === CustomerState.WalkingToShelf || this.state === CustomerState.Browsing;
    const finished =
      this.state === CustomerState.WalkingToCheckout || this.state === CustomerState.Queuing;
    if (!shopping && !finished) return null;
    const value = (items: readonly CatalogItem[]): number =>
      items.reduce((sum, item) => sum + item.price, 0);
    const roll = this.nervesRng();
    if (roll < ALARM.walkOut) {
      this.checkout?.removeFromQueue(this);
      this.abandoned = true;
      this.walkedOutWhy = WalkOut.Fright;
      this.cheer -= MOOD.walkedOut;
      this.leave(map);
      return { left: true, lost: value(this.basket) };
    }
    if (!shopping || this.stops.length < 2 || roll > ALARM.walkOut + ALARM.cutShort) return null;
    const skipped = this.stops.splice(1).flatMap((stop) => stop.items);
    for (const item of skipped) this.basket.splice(this.basket.indexOf(item), 1);
    return { left: false, lost: value(skipped) };
  }

  /**
   * The store is closing: anybody still shopping finishes what they are doing and goes to pay.
   * Returns the retail value of what they will now not buy.
   */
  hurryForClosing(): number {
    const shopping =
      this.state === CustomerState.WalkingToShelf || this.state === CustomerState.Browsing;
    if (!shopping) return 0;
    const skipped = this.stops.splice(1).flatMap((stop) => stop.items);
    for (const item of skipped) this.basket.splice(this.basket.indexOf(item), 1);
    return skipped.reduce((sum, item) => sum + item.price, 0);
  }

  /** Decides what happens when the next item goes over the scanner. */
  rollScan(kind: CheckoutKind, guardians: number, hasGate = false): ScanOutcome {
    const roll = this.rng();
    if (kind === CheckoutKind.Manned) {
      return roll < ERRORS.mannedMissed ? ScanOutcome.ForgottenMissed : ScanOutcome.Ok;
    }
    const misBag = ERRORS.misBag * this.conditions.errors;
    if (roll < misBag) return ScanOutcome.MisBag;
    if (roll < misBag + ERRORS.forgottenScan * this.conditions.errors) {
      const detection = Math.min(
        ERRORS.detectionMax,
        ERRORS.detectionBase +
          guardians * ERRORS.detectionPerGuardian +
          (hasGate ? ERRORS.detectionGate : 0),
      );
      return this.rng() < detection ? ScanOutcome.ForgottenCaught : ScanOutcome.ForgottenMissed;
    }
    return ScanOutcome.Ok;
  }

  /** Books the next item as paid for, or as shrinkage if its scan was missed. */
  recordItem(outcome: ScanOutcome): void {
    const item = this.basket[this.itemsScanned++];
    if (outcome === ScanOutcome.ForgottenMissed) {
      this.unpaid += item.price;
      this.shrinkageCost += item.price * (1 - ECONOMICS.grossMargin);
    } else {
      this.grossRevenue += item.price;
    }
  }

  /** Decides, once per visit, whether staff stop this customer on suspicion of theft. */
  rollSuspicion(): boolean {
    if (this.suspicionRolled) return false;
    this.suspicionRolled = true;
    this.wasGuilty = this.shrinkage;
    this.suspected = this.rng() < (this.wasGuilty ? THEFT.suspectGuilty : THEFT.suspectInnocent);
    return this.suspected;
  }

  /** Pays for anything that was missed. */
  settleUp(): void {
    this.grossRevenue += this.unpaid;
    this.unpaid = 0;
    this.shrinkageCost = 0;
  }

  waitAtGate(map: TileMap, slot: Point): void {
    this.state = CustomerState.AtGate;
    this.path = map.findPath(this.position, slot) ?? [];
  }

  leave(map: TileMap): void {
    this.state = CustomerState.Leaving;
    this.path = map.findPath(this.position, LAYOUT.exit) ?? [];
  }

  metrics(clock: number): CustomerMetrics {
    return {
      id: this.id,
      profile: this.profile,
      grossRevenue: this.grossRevenue,
      laborCost: this.laborCost,
      guardianCost: this.guardianCost,
      shrinkage: this.shrinkage,
      shrinkageCost: this.shrinkageCost,
      queueSeconds: this.queueSeconds,
      timeInStore: (this.leftAt ?? clock) - this.enteredAt,
      servedBy: this.abandoned ? null : (this.checkout?.kind ?? null),
      abandoned: this.abandoned,
      mood: this.mood,
      wontReturn: this.wontReturn,
      basketValue: this.basket.reduce((sum, item) => sum + item.price, 0),
      walkedOut: this.walkedOutWhy,
      switches: this.switches,
    };
  }

  /** Buys far more than they need, and more still if the shelves already look bare. */
  private joinPanic(scarcity: number): void {
    const [calm, frantic] = PANIC.joinIn;
    const grabs = (chance: number): boolean => this.nervesRng() < chance;
    const joins = grabs(calm + (frantic - calm) * scarcity);
    for (const [category, most] of Object.entries(PANIC.hoarded)) {
      const wanted = this.basket.find((item) => item.category === category);
      const item =
        wanted ??
        (joins && category === Category.ToiletRoll
          ? CATALOG.find((each) => each.category === category)
          : undefined);
      if (!item) continue;
      const extra = randomInt(
        this.nervesRng,
        1,
        Math.max(1, Math.round(most * (0.5 + scarcity / 2))),
      );
      for (let i = 0; i < extra; i++) this.basket.push(item);
    }
  }

  private ration(): void {
    const had = new Map<string, number>();
    const allowed = this.basket.filter((item) => {
      if (!(item.category in PANIC.hoarded)) return true;
      const count = (had.get(item.id) ?? 0) + 1;
      had.set(item.id, count);
      return count <= PANIC.limit;
    });
    this.basket.splice(0, this.basket.length, ...allowed);
  }

  /** One stop per category in the basket, visited from left to right. */
  private planStops(map: TileMap): Stop[] {
    const wanted = new Map<Category, CatalogItem[]>();
    for (const item of this.basket) {
      const category = map.hasFoodToGo ? item.category : (item.elsewhere ?? item.category);
      wanted.set(category, [...(wanted.get(category) ?? []), item]);
    }
    const [minDwell, maxDwell] = PROFILES[this.profile].dwellPerItem;
    return [...wanted]
      .map(([category, items]) => ({
        position: randomChoice(this.rng, map.browsingSpots(category)),
        items,
        dwellSeconds:
          (items.length * randomRange(this.rng, minDwell, maxDwell)) / this.conditions.hurry,
      }))
      .sort((a, b) => a.position.x - b.position.x);
  }

  private pickItems(world: CustomerWorld): void {
    const stop = this.stops.shift();
    if (!stop) return;
    const found = world.takeStock(stop.position.shelf, stop.items.length);
    this.itemsPicked += found;
    this.picked.push(...stop.items.slice(0, found));
    const missing = stop.items.slice(found);
    if (missing.length === 0) return;
    this.irritation += ANGER.soldOut;
    for (const item of missing) this.basket.splice(this.basket.indexOf(item), 1);
    world.reportMissing(missing.reduce((sum, item) => sum + item.price, 0));
  }

  private headToNextStop(map: TileMap): void {
    const next = this.stops[0];
    if (next) {
      this.state = CustomerState.WalkingToShelf;
      this.path = map.findPath(this.position, next.position) ?? [];
      return;
    }
    if (this.basket.length === 0) {
      // Everything they came for had sold out.
      this.abandoned = true;
      this.leave(map);
      return;
    }
    this.state = CustomerState.WalkingToCheckout;
    // Head for the front of the store from wherever they finished shopping.
    const x = Math.round(this.position.x) + randomInt(this.rng, -4, 4);
    const staging = { x: clamp(x, LAYOUT.penX, SHOP_WIDTH - 6), y: LAYOUT.stagingY };
    this.path = map.findPath(this.position, staging) ?? [];
  }

  private moveUpQueue(): void {
    if (!this.checkout || this.crossing) return;
    const slot = this.checkout.line.slot(this.checkout.queue.indexOf(this));
    const there = this.position.x === slot.x && this.position.y === slot.y;
    this.path = there ? [] : [slot];
  }

  /**
   * Looks at how the queue is going. They give up if they have waited longer than they will put up
   * with, or if it now looks hopeless, unless they are nearly there. Otherwise they may move to a
   * queue that looks quicker.
   */
  private reconsider(world: CustomerWorld): void {
    const checkout = this.checkout;
    if (!checkout || this.crossing) return;
    const place = checkout.queue.indexOf(this);
    this.stalled = place < this.lastPlace ? 0 : this.stalled + QUEUE.lookEvery;
    this.lastPlace = place;
    // Whoever is next in line has no reason to give up now.
    if (place <= 0) return;
    // A queue that has not moved for a while looks as if it will take at least that long again.
    const remaining = Math.max(checkout.line.estimateWaitAt(place), this.stalled);
    if (remaining < QUEUE.nearFront) return;
    const tolerance = this.tolerance;
    const ahead = this.perceivedWait(remaining, place);
    if (this.queueSeconds > tolerance || this.queueSeconds + ahead > tolerance * QUEUE.hopeless) {
      this.walkOut(world, WalkOut.Reneged);
      return;
    }
    if (this.switches >= QUEUE.switchesMost) return;
    const quicker = world.quickerLane(this, remaining);
    if (!quicker) return;
    checkout.removeFromQueue(this);
    quicker.join(this);
    this.checkout = quicker;
    this.switches++;
    this.crossing = true;
    this.stalled = 0;
    this.lastPlace = -1;
    this.path =
      world.map.findPath(this.position, quicker.line.slot(quicker.queue.length - 1)) ?? [];
  }

  /** Leaves their shopping where they stand and heads for the door. */
  private walkOut(world: CustomerWorld, why: WalkOut): void {
    this.checkout?.removeFromQueue(this);
    this.checkout = null;
    this.abandoned = true;
    this.walkedOutWhy = why;
    this.cheer -= why === WalkOut.TurnedRound ? MOOD.turnedRound : MOOD.walkedOut;
    this.angry ||= this.irritation >= this.limit;
    world.walkedOut(this, why);
    this.leave(world.map);
  }
}
