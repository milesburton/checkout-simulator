import { ALARM, POLICE, THEFT } from '../../data';
import type { Tile, TileMap } from '../../tileMap';
import { createRng, randomExponential, randomRange } from '../../utils';
import type { Rng } from '../../utils';
import type { Checkout, HelpRequest } from '../Checkout';
import type { Customer } from '../Customer';
import { PoliceVisit, suspectMatter, thiefMatter } from '../Police';
import type { PoliceMatter, PoliceWorld } from '../Police';
import { SecurityGuard } from '../SecurityGuard';
import type { SecurityWorld } from '../SecurityGuard';
import { Thief } from '../Thief';
import type { ThiefWorld } from '../Thief';
import { HelpReason, PoliceState, ThiefKind, ThiefState } from '../types';
import type { Point, SimEvents } from '../types';
import type { EventEmitter } from '../../utils';
import type { StoreContext } from './context';

/** What security needs from the rest of the store. */
export interface SecurityDeps {
  readonly events: EventEmitter<SimEvents>;
  customers(): readonly Customer[];
  checkouts(): readonly Checkout[];
  /** Whether any shop-floor staff are at work near this spot, and so might see a thief. */
  staffNear(position: Point, within: number): boolean;
  takeStock(shelf: Tile, wanted: number): number;
  /** Somebody walked out, leaving their shopping on the floor. */
  leaveShopping(customer: Customer): void;
}

/** Shoplifters, the security guards who chase them, and the police who come for them. */
export class Security implements PoliceWorld, SecurityWorld, ThiefWorld {
  thieves: Thief[] = [];
  readonly guards: SecurityGuard[];
  police: PoliceVisit | null = null;

  /** Suspects being kept at a self-checkout until the police come. */
  private suspects: HelpRequest[] = [];
  private nextThief: number;
  // Thieves have their own generator, so the same ones turn up whatever the settings are.
  private readonly theftRng: Rng;
  private readonly policeRng: Rng;

  constructor(
    private readonly store: StoreContext,
    private readonly deps: SecurityDeps,
  ) {
    const { seed, securityGuards } = store.config;
    this.guards = Array.from(
      { length: securityGuards },
      (_, id) => new SecurityGuard(id, createRng(seed + 104729 * (id + 1))),
    );
    this.theftRng = createRng(seed ^ 0x5f3759df);
    this.policeRng = createRng(seed ^ 0x510e527f);
    this.nextThief = this.thiefGap();
  }

  get map(): TileMap {
    return this.store.map;
  }

  get clock(): number {
    return this.store.clock;
  }

  get hasGuards(): boolean {
    return this.guards.length > 0;
  }

  /** Thieves turn up whether or not the store is open, but only come in while it is. */
  admitThieves(isOpen: boolean): void {
    while (this.store.clock >= this.nextThief) {
      const rng = createRng(Math.floor(this.theftRng() * 2 ** 32));
      if (isOpen) this.thieves.push(new Thief(++this.store.totals.thieves, rng, this.store.map));
      this.nextThief += this.thiefGap();
    }
  }

  update(dt: number): void {
    for (const thief of this.thieves) thief.update(dt, this);
    this.managePolice(dt);
    for (const guard of this.guards) guard.update(dt, this);
    this.recordEscapes();
  }

  takeStock(shelf: Tile, wanted: number): number {
    return this.deps.takeStock(shelf, wanted);
  }

  chanceOfNotice(position: Point): number {
    const isNear = (other: Point): boolean =>
      Math.hypot(other.x - position.x, other.y - position.y) < 7;
    const staffNearby =
      this.guards.some((guard) => isNear(guard.position)) || this.deps.staffNear(position, 7);
    return (
      THEFT.noticedByChance +
      (this.hasGuards ? THEFT.noticedOnCamera : 0) +
      (staffNearby ? THEFT.noticedByNearbyStaff : 0)
    );
  }

  raiseAlarm(thief: Thief): void {
    this.deps.events.emit('alarm', { thief: thief.id, kind: thief.kind });
    this.store.notice(
      thief.kind === ThiefKind.TrolleyDash
        ? `Trolley dash! ${thief.items} items heading for the door`
        : 'Shoplifter spotted',
    );
  }

  claimSuspect(): HelpRequest | null {
    const request = this.deps
      .checkouts()
      .map((checkout) => checkout.help)
      .find((help) => help?.reason === HelpReason.Suspicion && !help.securityClaimed);
    if (!request) return null;
    request.securityClaimed = true;
    return request;
  }

  claimThief(): Thief | null {
    const thief = this.thieves.find(
      (each) => each.noticed && !each.pursued && each.state === ThiefState.Escaping,
    );
    if (!thief) return null;
    thief.pursued = true;
    return thief;
  }

  thiefCaught(thief: Thief): void {
    this.store.totals.caught++;
    this.store.notice(`${thief.kind} stopped, stock recovered. Police called`);
  }

  /** Has the police called to a suspect at a self-checkout, if security is with them. */
  callPoliceTo(request: HelpRequest): boolean {
    const customer = request.checkout.current;
    if (request.reason !== HelpReason.Suspicion || !request.securityPresent) return false;
    if (!customer?.needsPolice()) return false;
    this.suspects.push(request);
    this.store.notice(`Police called to self-checkout ${request.checkout.lane + 1}`);
    return true;
  }

  nextPoliceMatter(): PoliceMatter | null {
    const thief = this.heldThief();
    if (thief) return thiefMatter(thief);
    const request = this.suspects.shift();
    const customer = request?.checkout.current;
    if (!request || !customer) return null;
    this.store.totals.policeAtCheckout++;
    return suspectMatter(request, customer, this.policeRng);
  }

  /** Where incidents block the way: thieves running or held, and officers leading them out. */
  incidents(): Point[] {
    const spots: Point[] = this.thieves
      .filter((thief) => thief.isRunning || thief.state === ThiefState.Detained)
      .map((thief) => thief.position);
    if (this.police?.state === PoliceState.Leaving) spots.push(this.police.officers[0].position);
    return spots;
  }

  private heldThief(): Thief | null {
    return this.thieves.find((thief) => thief.state === ThiefState.Held) ?? null;
  }

  private managePolice(dt: number): void {
    const { store } = this;
    if (!this.police) {
      if (!this.heldThief() && this.suspects.length === 0) return;
      const response = randomRange(this.policeRng, ...POLICE.response);
      this.police = new PoliceVisit(store.clock + response);
      store.carPark.police.expect(this.police.arrivesAt);
      return;
    }
    const { police } = this;
    const before = police.state;
    police.update(dt, this);
    this.alarmShoppers(police);
    if (police.state === before) return;
    if (before === PoliceState.OnTheWay) store.notice('Police have arrived');
    if (police.state !== PoliceState.Gone) return;
    store.totals.policeVisits++;
    store.carPark.police.leave(police.custody.map(({ id }) => ({ id, profile: null })));
    const count = police.custody.length;
    const taken = count === 1 ? 'a thief' : `${count} thieves`;
    store.notice(count === 0 ? 'Police have left' : `Police took ${taken} away`);
    this.police = null;
  }

  /** People who come across officers at work do not all carry on shopping. */
  private alarmShoppers({ officers, seenBy }: PoliceVisit): void {
    if (officers.length === 0) return;
    const { totals } = this.store;
    const { x, y } = officers[0].position;
    let left = 0;
    for (const customer of this.deps.customers()) {
      if (seenBy.has(customer.id)) continue;
      const { position } = customer;
      if (Math.hypot(position.x - x, position.y - y) > ALARM.radius) continue;
      seenBy.add(customer.id);
      const reaction = customer.takeFright(this.store.map);
      if (!reaction) continue;
      totals.lostToAlarm += reaction.lost;
      if (reaction.left) {
        left++;
        this.deps.leaveShopping(customer);
      } else totals.cutShort++;
    }
    totals.scaredOff += left;
    if (left > 0) this.store.notice(`${left} alarmed by the police and walked out`);
  }

  private recordEscapes(): void {
    const gone = this.thieves.filter((thief) => thief.state === ThiefState.Gone);
    if (gone.length === 0) return;
    this.thieves = this.thieves.filter((thief) => thief.state !== ThiefState.Gone);
    for (const thief of gone) {
      if (thief.caught) continue;
      this.store.totals.escaped++;
      this.store.totals.stolen += thief.haul;
      const trolley = thief.kind === ThiefKind.TrolleyDash;
      this.store.carPark.thiefEscaped(thief.id, thief.door, { trolley, items: thief.items });
      if (thief.noticed) {
        this.store.notice(`${thief.kind} got away with £${thief.haul.toFixed(0)} of stock`);
      }
    }
  }

  private thiefGap(): number {
    return randomExponential(
      this.theftRng,
      3600 / (THEFT.thievesPerHour * this.store.conditions.theft),
    );
  }
}
