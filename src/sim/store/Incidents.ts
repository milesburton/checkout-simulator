import {
  CARD_OUTAGE,
  CATALOG,
  CHECKOUT_FAULT,
  CYBER_ATTACK,
  POWER_CUT,
} from '../../data';
import { createRng, randomInt } from '../../utils';
import type { Rng } from '../../utils';
import type { Tile } from '../../tileMap';
import type { Checkout } from '../Checkout';
import type { Conditions } from '../conditions';
import type { Customer, CustomerWorld } from '../Customer';
import { customerRng, fillBasket, pickProfile } from '../customer/origins';
import { Category, CheckoutKind, CustomerState, Incident } from '../types';
import type { IncidentSpell, IncidentStats } from '../types';
import type { StoreContext } from './context';
import { planIncidents } from './incidentPlan';

/** What incidents act on: the people in the store, the lanes, the dock and the order desk. */
export interface IncidentDeps {
  customers(): readonly Customer[];
  readonly checkouts: readonly Checkout[];
  /** Where people who leave their shopping are sent. */
  readonly world: CustomerWorld;
  /** Lorries stop while it is set. */
  readonly dock: { held: boolean; readonly cancelled: number };
  /** Orders that would come in while the system is down are refused. */
  readonly orders: {
    offlineAt: (clock: number) => boolean;
    readonly refused: { readonly orders: number; readonly value: number };
  };
  /** Sends somebody who reached the door home again. Returns the conditions they set off in. */
  sendHome(id: number): Conditions;
  /** Sends any couriers still inside out when the doors close. */
  evacuateCouriers(): void;
  /** Pauses or resumes shelf restocking. */
  pauseRestocking(paused: boolean): void;
}

const NEWS: Readonly<Record<Incident, { starts: string; ends: string }>> = {
  [Incident.CardOutage]: {
    starts: 'Card payments are down: cash only, and most self-checkouts cannot take it',
    ends: 'Card payments are working again',
  },
  [Incident.CyberAttack]: {
    starts: 'Cyber attack: ordering and stock systems are down, so no lorries or app orders',
    ends: 'Systems are back up: orders and deliveries resume',
  },
  [Incident.PowerCut]: {
    starts: 'Power cut: the doors are shut and everybody still shopping is asked to leave',
    ends: 'The power is back on and the doors have reopened',
  },
  [Incident.FreezerFailure]: {
    starts: 'The frozen food cabinets have failed: the aisle is closed and the stock thrown away',
    ends: 'The freezers are fixed and the frozen aisle has reopened',
  },
  [Incident.CheckoutFault]: {
    starts: 'Self-checkouts have broken down: an engineer has been called',
    ends: 'The engineer has fixed the self-checkouts',
  },
};

/** Separate from everything else, so who carries cash changes nothing else about anybody. */
const CASH_SEED = 0x1b873593;
const FAULT_SEED = 0x5bd1e995;

const FROZEN = CATALOG.filter((item) => item.category === Category.Frozen);
const FROZEN_COST = FROZEN.reduce((sum, item) => sum + item.cost, 0) / FROZEN.length;
const CHILLED_CATEGORIES = new Set<Category>([Category.Dairy, Category.Chilled]);
const CHILLED_COST =
  CATALOG.filter((item) => CHILLED_CATEGORIES.has(item.category)).reduce((sum, item) => sum + item.cost, 0) /
  CATALOG.filter((item) => CHILLED_CATEGORIES.has(item.category)).length;

/**
 * Incidents: card payments failing, a cyber attack, a power cut or a freezer failure, each for a
 * while, and what they cost. With none planned it changes nothing.
 */
export class Incidents {
  /** Everything planned for the run, in order. */
  readonly planned: readonly IncidentSpell[];
  active: IncidentSpell | null = null;

  private next = 0;
  private nextSweep = 0;
  private turnedAway = 0;
  private walkedOut = 0;
  private lostSales = 0;
  private written = { items: 0, cost: 0 };
  /** Whether the freezers have already warmed up in the current power cut. */
  private thawed = false;
  /** Whether the chilled cabinets have already warmed up in the current power cut. */
  private chilledWarmed = false;
  /** Which self-checkouts break down. */
  private readonly faultRng: Rng;

  constructor(
    private readonly store: StoreContext,
    private readonly deps: IncidentDeps,
  ) {
    this.planned = planIncidents(store.config);
    this.faultRng = createRng(store.config.seed ^ FAULT_SEED);
    const attacks = this.planned.filter(({ kind }) => kind === Incident.CyberAttack);
    if (attacks.length > 0) {
      deps.orders.offlineAt = (clock) =>
        attacks.some(({ from, to }) => clock >= from && clock < to);
    }
  }

  /** Whether the doors are shut to new customers. */
  get doorsShut(): boolean {
    return this.active?.kind === Incident.PowerCut;
  }

  update(): void {
    const { clock } = this.store;
    const { active } = this;
    if (active && clock >= active.to) this.end(active);
    const due = this.planned[this.next];
    if (!this.active && due && clock >= due.from) {
      this.next++;
      this.begin(due);
    }
    if (!this.active || clock < this.nextSweep) return;
    this.nextSweep = clock + 1;
    this.sweep(this.active);
  }

  /** Sends somebody away from the door if it is shut. Returns true if it is. */
  turnAway(id: number): boolean {
    if (!this.doorsShut) return false;
    const conditions = this.deps.sendHome(id);
    const rng = customerRng(this.store.config.seed, id);
    const basket = fillBasket(rng, pickProfile(rng, conditions), conditions);
    this.turnedAway++;
    this.lostSales += basket.reduce((sum, item) => sum + item.price, 0);
    return true;
  }

  stats(): IncidentStats {
    const { clock } = this.store;
    const log = this.planned.slice(0, this.next);
    const { refused } = this.deps.orders;
    return {
      active: this.active,
      log,
      disruptionSeconds: log.reduce(
        (sum, { from, to }) => sum + Math.max(0, Math.min(clock, to) - from),
        0,
      ),
      walkedOut: this.walkedOut,
      turnedAway: this.turnedAway,
      ordersRefused: refused.orders,
      lorriesCancelled: this.deps.dock.cancelled,
      salesLost: this.lostSales + refused.value,
      itemsWrittenOff: this.written.items,
      writtenOffCost: this.written.cost,
    };
  }

  private begin(spell: IncidentSpell): void {
    this.active = spell;
    this.nextSweep = this.store.clock;
    this.store.notice(NEWS[spell.kind].starts);
    const { checkouts, dock } = this.deps;
    switch (spell.kind) {
      case Incident.CardOutage: {
        const machines = checkouts.filter(({ kind }) => kind === CheckoutKind.Self);
        const takeCash = Math.round(machines.length * CARD_OUTAGE.cashSelfCheckouts);
        for (const checkout of checkouts) {
          const cash =
            checkout.kind === CheckoutKind.Manned || machines.indexOf(checkout) < takeCash;
          if (!cash) checkout.outOfOrder = 'Card payments unavailable';
          checkout.paymentPace =
            checkout.kind === CheckoutKind.Manned
              ? CARD_OUTAGE.tillPayment
              : CARD_OUTAGE.selfPayment;
        }
        break;
      }
      case Incident.CyberAttack:
        dock.held = true;
        for (const checkout of checkouts) checkout.paymentPace = CYBER_ATTACK.payment;
        this.deps.pauseRestocking(true);
        break;
      case Incident.PowerCut:
        this.thawed = false;
        this.chilledWarmed = false;
        for (const checkout of checkouts) checkout.outOfOrder = 'Power cut';
        this.deps.evacuateCouriers();
        this.deps.pauseRestocking(true);
        break;
      case Incident.FreezerFailure:
        for (const shelf of this.frozenShelves()) shelf.outOfOrder = true;
        this.writeOffFrozen();
        break;
      case Incident.CheckoutFault:
        this.breakDown();
        break;
    }
  }

  private end(spell: IncidentSpell): void {
    this.active = null;
    for (const checkout of this.deps.checkouts) {
      checkout.outOfOrder = null;
      checkout.paymentPace = 1;
    }
    this.deps.dock.held = false;
    for (const shelf of this.frozenShelves()) shelf.outOfOrder = false;
    if (spell.kind === Incident.PowerCut || spell.kind === Incident.CyberAttack) {
      this.deps.pauseRestocking(false);
    }
    this.store.notice(NEWS[spell.kind].ends);
  }

  /** Whoever the incident stops from paying, or is asked to leave, goes. */
  private sweep({ kind, from }: IncidentSpell): void {
    const leaves = (customer: Customer): boolean => {
      if (kind === Incident.PowerCut) return true;
      // They find out at the checkouts, once they have done their shopping.
      const done =
        customer.state === CustomerState.WalkingToCheckout ||
        customer.state === CustomerState.Queuing;
      return kind === Incident.CardOutage && done && !this.carriesCash(customer.id);
    };
    for (const customer of this.deps.customers()) {
      if (!leaves(customer)) continue;
      const value = customer.basket.reduce((sum, item) => sum + item.price, 0);
      if (!customer.abandonShopping(this.deps.world)) continue;
      this.walkedOut++;
      this.lostSales += value;
    }
    const elapsed = this.store.clock - from;
    if (kind === Incident.PowerCut && elapsed >= POWER_CUT.freezersHold && !this.thawed) {
      this.thawed = true;
      this.writeOffFrozen();
    }
    if (kind === Incident.PowerCut && elapsed >= POWER_CUT.chilledHold && !this.chilledWarmed) {
      this.chilledWarmed = true;
      this.writeOffChilled();
    }
  }

  /** A few self-checkouts, chosen from the seed, stop taking anybody new. */
  private breakDown(): void {
    const machines = this.deps.checkouts.filter(({ kind }) => kind === CheckoutKind.Self);
    const count = Math.min(machines.length, randomInt(this.faultRng, ...CHECKOUT_FAULT.machines));
    for (let i = 0; i < count; i++) {
      const working = machines.filter((each) => each.outOfOrder === null);
      working[randomInt(this.faultRng, 0, working.length - 1)].outOfOrder = 'Out of order';
    }
  }

  private carriesCash(id: number): boolean {
    return customerRng(this.store.config.seed ^ CASH_SEED, id)() < CARD_OUTAGE.carryCash;
  }

  private frozenShelves(): Tile[] {
    return this.store.map.shelves.filter(({ category }) => category === Category.Frozen);
  }

  /** Chilled and dairy food held above 8 °C for 4+ hours must be discarded. */
  private writeOffChilled(): void {
    let items = 0;
    for (const shelf of this.store.map.shelves) {
      if (!CHILLED_CATEGORIES.has(shelf.category as Category)) continue;
      items += Math.floor(shelf.stock);
      shelf.stock = 0;
    }
    if (items === 0) return;
    this.written.items += items;
    this.written.cost += items * CHILLED_COST;
    this.store.notice(
      `${items} chilled items written off after 4 hours without power, costing £${Math.round(items * CHILLED_COST)}`,
    );
  }

  /** Food that has thawed cannot be sold or frozen again, so all of it is thrown away. */
  private writeOffFrozen(): void {
    let items = 0;
    for (const shelf of this.frozenShelves()) {
      items += Math.floor(shelf.stock);
      shelf.stock = 0;
    }
    if (items === 0) return;
    this.written.items += items;
    this.written.cost += items * FROZEN_COST;
    this.store.notice(
      `${items} frozen items thrown away, at a cost of £${Math.round(items * FROZEN_COST)}`,
    );
  }
}
