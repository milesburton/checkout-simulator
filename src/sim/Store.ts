import {
  ANGER,
  DEFAULT_CONFIG,
  DISRUPTION,
  ECONOMICS,
  FORECAST,
  FUEL,
  GO_BACKS,
  LANE_COUNT,
  MAX_GUARDIANS,
  MAX_ORDER_STAFF,
  MAX_SHELF_FILLERS,
  MAX_SECURITY_GUARDS,
  MAX_ZOOM,
  MIN_ZOOM,
  MOBILITY,
  OUTSIDE,
  ALARM,
  PACE,
  POLICE,
  PROFILES,
  QUEUE,
  RETURN_BUSINESS,
  SELF_CHECKOUT_ITEM_LIMIT,
  SITE,
  STAFF,
  STEP_SECONDS,
  DELIVERY,
  PANIC,
  STOCK,
  THEFT,
  TRADING,
  WAREHOUSE,
  WEATHERS,
} from '../data';
import { LAYOUT, TileMap } from '../tileMap';
import type { Tile } from '../tileMap';
import {
  randomChoice,
  EventEmitter,
  clamp,
  createRng,
  project,
  randomExponential,
  randomRange,
  screenToWorld,
  unproject,
} from '../utils';
import type { Rng } from '../utils';
import { CarPark } from './CarPark';
import { Cashier } from './Cashier';
import { MannedCheckout, QueueLine, SelfCheckout } from './Checkout';
import type { Checkout, CheckoutWorld, HelpRequest } from './Checkout';
import { conditionsFor } from './conditions';
import type { Conditions } from './conditions';
import { footfallAt, lunchAt, runStart } from './day';
import { forecast } from './forecast';
import type { Spell } from './forecast';
import { Courier } from './Courier';
import { Forecourt } from './Forecourt';
import type { CourierWorld } from './Courier';
import { AppOrder, OrderStaff, OrderState } from './Orders';
import type { OrderWorld } from './Orders';
import type { StaffJob } from './jobs';
import { Customer, profileOf } from './Customer';
import type { CustomerWorld } from './Customer';
import { GoBack, GoBackRun } from './GoBack';
import { Guardian } from './Guardian';
import type { GuardianWorld } from './Guardian';
import { ReceiptGate } from './ReceiptGate';
import { RestockRun } from './RestockRun';
import { LorryVisit, Stockroom, WarehouseWorker, randomFloor } from './Stockroom';
import type { Spill, WarehouseWorld } from './Stockroom';
import { SecurityGuard } from './SecurityGuard';
import type { SecurityWorld } from './SecurityGuard';
import { PoliceVisit, suspectMatter, thiefMatter } from './Police';
import type { PoliceMatter, PoliceWorld } from './Police';
import { Thief } from './Thief';
import { MOBILITY_NAMES, grievance } from './thoughts';
import type { ThiefWorld } from './Thief';
import {
  CashierState,
  Category,
  CheckoutKind,
  CourierState,
  CustomerProfile,
  CustomerState,
  DayPhase,
  GuardianState,
  HelpReason,
  Mobility,
  PoliceState,
  StoreEvent,
  ThiefKind,
  ThiefState,
  WalkOut,
  Weather,
} from './types';
import type {
  CatalogItem,
  Sky,
  Camera,
  CustomerMetrics,
  LaneStats,
  Point,
  SimConfig,
  SimEvents,
  StoreStats,
  Viewport,
} from './types';

interface LaneTotals {
  served: number;
  queueSeconds: number;
}

/** Running totals over customers who have left, so getStats() stays cheap every frame. */
interface Totals {
  departed: number;
  abandoned: number;
  missedSales: number;
  thieves: number;
  caught: number;
  escaped: number;
  stolen: number;
  suspects: number;
  wronglySuspected: number;
  policeVisits: number;
  policeAtCheckout: number;
  scaredOff: number;
  cutShort: number;
  lostToAlarm: number;
  /** Seconds of till and guardian staff time spent filling shelves. */
  cashierRestocking: number;
  guardianRestocking: number;
  couriers: number;
  collected: number;
  cancelled: number;
  courierWait: number;
  deliveryRevenue: number;
  orderItemsMissing: number;
  orderReadySeconds: number;
  ordersReady: number;
  rows: number;
  stormedOut: number;
  mobilityCustomers: number;
  moodOnLeaving: number;
  wontReturn: number;
  gaveUpSelf: number;
  reachHelp: number;
  staffUpset: number;
  lorries: number;
  spills: number;
  spillsMopped: number;
  balked: number;
  reneged: number;
  lockedOut: number;
  closingCutShort: number;
  turnedRound: number;
  switched: number;
  walkedOutValue: number;
  goBacks: number;
  itemsReturned: number;
  itemsBinned: number;
  binnedCost: number;
  goBackSeconds: number;
  futureSpendLost: number;
  timeInStore: number;
  queueSeconds: number;
  revenue: number;
  shrinkage: number;
  lanes: Record<CheckoutKind, LaneTotals>;
}

const IN_THE_AISLES: ReadonlySet<CustomerState> = new Set([
  CustomerState.WalkingToShelf,
  CustomerState.Browsing,
  CustomerState.WalkingToCheckout,
  CustomerState.Leaving,
]);

function emptyTotals(): Totals {
  return {
    departed: 0,
    abandoned: 0,
    missedSales: 0,
    thieves: 0,
    caught: 0,
    escaped: 0,
    stolen: 0,
    suspects: 0,
    wronglySuspected: 0,
    policeVisits: 0,
    policeAtCheckout: 0,
    scaredOff: 0,
    cutShort: 0,
    lostToAlarm: 0,
    cashierRestocking: 0,
    guardianRestocking: 0,
    couriers: 0,
    collected: 0,
    cancelled: 0,
    courierWait: 0,
    orderItemsMissing: 0,
    orderReadySeconds: 0,
    ordersReady: 0,
    deliveryRevenue: 0,
    rows: 0,
    stormedOut: 0,
    mobilityCustomers: 0,
    moodOnLeaving: 0,
    wontReturn: 0,
    gaveUpSelf: 0,
    reachHelp: 0,
    staffUpset: 0,
    lorries: 0,
    spills: 0,
    spillsMopped: 0,
    balked: 0,
    reneged: 0,
    lockedOut: 0,
    closingCutShort: 0,
    turnedRound: 0,
    switched: 0,
    walkedOutValue: 0,
    goBacks: 0,
    itemsReturned: 0,
    itemsBinned: 0,
    binnedCost: 0,
    goBackSeconds: 0,
    futureSpendLost: 0,
    timeInStore: 0,
    queueSeconds: 0,
    revenue: 0,
    shrinkage: 0,
    lanes: {
      [CheckoutKind.Self]: { served: 0, queueSeconds: 0 },
      [CheckoutKind.Manned]: { served: 0, queueSeconds: 0 },
    },
  };
}

const average = (sum: number, count: number): number => (count === 0 ? 0 : sum / count);

const WEATHER_NEWS: Readonly<Record<Weather, string>> = {
  [Weather.Fine]: 'The weather has brightened up',
  [Weather.Rain]: 'It has started to rain',
  [Weather.Snow]: 'It has started to snow',
  [Weather.Cold]: 'It has turned cold',
  [Weather.Hot]: 'It has turned hot',
};

function firstFree(taken: ReadonlySet<number>): number {
  let slot = 0;
  while (taken.has(slot)) slot++;
  return slot;
}

function sanitise(config: SimConfig): SimConfig {
  return {
    customersPerMinute: Math.max(0, config.customersPerMinute),
    selfCheckoutRatio: clamp(config.selfCheckoutRatio, 0, 1),
    guardians: clamp(Math.round(config.guardians), 0, MAX_GUARDIANS),
    shelfFillers: clamp(Math.round(config.shelfFillers), 0, MAX_SHELF_FILLERS),
    orderStaff: clamp(Math.round(config.orderStaff), 0, MAX_ORDER_STAFF),
    foodToGo: config.foodToGo,
    receiptGate: config.receiptGate,
    securityGuards: clamp(Math.round(config.securityGuards), 0, MAX_SECURITY_GUARDS),
    deliveriesPerHour: Math.max(0, config.deliveriesPerHour),
    lorriesPerHour: Math.max(0, config.lorriesPerHour),
    weather: config.weather,
    changeableWeather: config.changeableWeather,
    season: config.season,
    event: config.event,
    purchaseLimit: config.purchaseLimit,
    fuelLimit: config.fuelLimit,
    opensAt: clamp(Math.round(config.opensAt), 0, 23),
    closesAt: clamp(Math.round(config.closesAt), Math.round(config.opensAt) + 1, 24),
    seed: config.seed,
  };
}

/** The simulation engine. Has no DOM dependency, so it runs headless in tests. */
export class Store
  implements
    CustomerWorld,
    CheckoutWorld,
    CourierWorld,
    GuardianWorld,
    OrderWorld,
    PoliceWorld,
    SecurityWorld,
    ThiefWorld,
    WarehouseWorld
{
  readonly events = new EventEmitter<SimEvents>();
  readonly camera: Camera = { x: 0, y: 0, zoom: 1 };

  config: SimConfig;
  map!: TileMap;
  customers: Customer[] = [];
  checkouts: Checkout[] = [];
  guardians: Guardian[] = [];
  cashiers: Cashier[] = [];
  securityGuards: SecurityGuard[] = [];
  thieves: Thief[] = [];
  police: PoliceVisit | null = null;
  couriers: Courier[] = [];
  /** App orders that have come in, or will by the time their courier is on the way. */
  orders: AppOrder[] = [];
  orderStaff: OrderStaff[] = [];
  /** Couriers whose order is in, waiting to set off for the store. */
  private dispatched: { courier: Courier; at: number }[] = [];
  carPark!: CarPark;
  forecourt!: Forecourt;
  stockroom!: Stockroom;
  warehouseWorkers: WarehouseWorker[] = [];
  lorry: LorryVisit | null = null;
  spills: Spill[] = [];
  /** Shopping left on the floor by people who walked out. */
  goBacks: GoBack[] = [];
  conditions!: Conditions;
  private spells: Spell[] = [];
  private spell = 0;
  /** What it was like when people set off, which is what they dressed and planned for. */
  private readonly setOffIn = new Map<number, Conditions>();
  gate: ReceiptGate | null = null;
  /** Metrics of everyone who has left, in order of departure. */
  departures: CustomerMetrics[] = [];

  private ticks = 0;
  private pendingSeconds = 0;
  private spawned = 0;
  private nextArrival = 0;
  private planned = 0;
  private expectedCouriers = new Map<number, Courier>();
  private nextCourier = 0;
  private courierCount = 0;
  private deliveryRng!: Rng;
  private temperRng!: Rng;
  private nextLorry = 0;
  private nextSpill = 0;
  private spillRng!: Rng;
  private warnedAboutStock = false;
  private arrivalRng!: Rng;
  private totals = emptyTotals();
  /** How far closing time has got. */
  private closing: 'open' | 'announced' | 'closed' = 'open';
  private helpRequests: HelpRequest[] = [];
  /** Suspects being kept at a self-checkout until the police come. */
  private suspects: HelpRequest[] = [];
  private policeRng!: Rng;
  /** Drivers who had given up, and when, the last time it was mentioned. */
  private lastTurnedAway = { count: 0, clock: -Infinity };
  private soldOut = new Set<Tile['category']>();
  private nextThief = 0;
  private theftRng!: Rng;
  /** People in the aisles, by tile index. */
  private readonly crowd = new Map<number, number>();
  private obstructions: (Point & { radius: number; speed: number })[] = [];

  constructor(config: Partial<SimConfig> = {}) {
    this.config = sanitise({ ...DEFAULT_CONFIG, ...config });
    this.events.on('error', ({ lane, reason }) => {
      const { help, current } = this.checkouts[lane];
      if (help) this.helpRequests.push(help);
      if (reason === HelpReason.Reach) {
        this.totals.reachHelp++;
        const who = current ? MOBILITY_NAMES[current.mobility] : 'Somebody';
        this.notice(`${who} cannot reach self-checkout ${lane + 1}: waiting for staff`);
      }
      if (reason !== HelpReason.Suspicion) return;
      this.totals.suspects++;
      if (!current?.wasGuilty) this.totals.wronglySuspected++;
      this.notice(`Suspected theft at self-checkout ${lane + 1}: staff diverted`);
    });
    this.reset();
    this.centreOn(project(this.map.width / 2, this.map.height / 2));
  }

  /** Simulated seconds since opening. Counted in ticks so it never drifts. */
  get clock(): number {
    return this.ticks * STEP_SECONDS;
  }

  /** Simulated seconds since the last tick, for drawing fast movement smoothly. */
  get sinceTick(): number {
    return this.pendingSeconds;
  }

  /** Seconds since midnight. */
  get timeOfDay(): number {
    return runStart(this.config) + this.clock;
  }

  /** Whether the doors are open to new customers. */
  get isOpen(): boolean {
    const now = this.timeOfDay;
    return now >= this.config.opensAt * 3600 && now < this.config.closesAt * 3600;
  }

  get phase(): DayPhase {
    const now = this.timeOfDay;
    const { opensAt, closesAt } = this.config;
    if (now < opensAt * 3600) return DayPhase.BeforeOpening;
    if (now >= closesAt * 3600) return DayPhase.Closed;
    return now >= closesAt * 3600 - TRADING.announce ? DayPhase.ClosingSoon : DayPhase.Open;
  }

  get isClosed(): boolean {
    return this.timeOfDay >= this.config.closesAt * 3600;
  }

  /** Over once the store has closed and the last customer has gone. */
  get finished(): boolean {
    if (!this.isClosed) return false;
    const overrun = this.timeOfDay >= this.config.closesAt * 3600 + TRADING.overrun;
    return this.customers.length === 0 || overrun;
  }

  get guardianCount(): number {
    return this.guardians.length;
  }

  /** Restarts the run. The camera and event listeners are kept. */
  reset(changes: Partial<SimConfig> = {}): void {
    this.config = sanitise({ ...this.config, ...changes });
    const { seed, selfCheckoutRatio, guardians, foodToGo, receiptGate, securityGuards } =
      this.config;
    const selfCount = Math.round(LANE_COUNT * selfCheckoutRatio);
    this.conditions = conditionsFor(this.config);
    this.spells = forecast(this.config);
    this.spell = 0;
    this.setOffIn.clear();

    this.map = TileMap.createStore(selfCount, foodToGo, receiptGate);
    const selfLine = new QueueLine(this.map.lanes[LANE_COUNT - 1].queue);
    this.checkouts = this.map.lanes.map((spot, lane) =>
      spot.kind === CheckoutKind.Manned
        ? new MannedCheckout(lane, spot)
        : new SelfCheckout(lane, spot, selfLine),
    );
    this.guardians = Array.from(
      { length: guardians },
      (_, id) => new Guardian(id, createRng(seed + 7919 * (id + 1)), this.map.posts),
    );
    this.gate = this.map.gateQueue.length > 0 ? new ReceiptGate(this.map) : null;
    const manned = this.checkouts.filter((checkout) => checkout.kind === CheckoutKind.Manned);
    this.cashiers = manned.map((checkout, id) => {
      const seat = this.map.seats[id % this.map.seats.length];
      return new Cashier(id, checkout, seat, ((id + 0.5) / manned.length) * STAFF.breakEvery);
    });
    this.securityGuards = Array.from(
      { length: securityGuards },
      (_, id) => new SecurityGuard(id, createRng(seed + 104729 * (id + 1))),
    );
    this.thieves = [];
    this.police = null;
    this.obstructions = [];
    // Thieves have their own generator, so the same ones turn up whatever the settings are.
    this.theftRng = createRng(seed ^ 0x5f3759df);
    this.nextThief = this.thiefGap();
    this.customers = [];
    this.departures = [];
    this.helpRequests = [];
    this.suspects = [];
    this.policeRng = createRng(seed ^ 0x510e527f);
    this.soldOut = new Set();
    this.lastTurnedAway = { count: 0, clock: -Infinity };
    this.totals = emptyTotals();
    this.closing = 'open';
    this.ticks = 0;
    this.pendingSeconds = 0;
    this.spawned = 0;
    this.arrivalRng = createRng(seed);
    this.nextArrival = this.arrivalGap(0);
    this.planned = 0;
    this.deliveryRng = createRng(seed ^ 0x1d872b41);
    this.temperRng = createRng(seed ^ 0x6b43a9b5);
    this.nextCourier = this.courierGap();
    this.courierCount = 0;
    this.couriers = [];
    this.orders = [];
    this.dispatched = [];
    this.orderStaff = Array.from(
      { length: this.config.orderStaff },
      (_, id) => new OrderStaff(id, createRng(seed + 7919 * (id + 31)), id === 0),
    );
    this.expectedCouriers = new Map();
    const stockRng = createRng(seed ^ 0x3ad8025f);
    for (const shelf of this.map.shelves) {
      shelf.stock = Math.round(STOCK.shelfCapacity * randomRange(stockRng, ...STOCK.opening));
    }
    this.spillRng = createRng(seed ^ 0x77c1d4ab);
    this.nextSpill = this.spillGap();
    this.spills = [];
    this.goBacks = [];
    this.stockroom = new Stockroom(this.map);
    this.restockRationed();
    this.warehouseWorkers = Array.from(
      { length: WAREHOUSE.staff + this.config.shelfFillers },
      (_, id) =>
        new WarehouseWorker(id, createRng(seed + 15485863 * (id + 1)), id >= WAREHOUSE.staff),
    );
    this.lorry = null;
    this.nextLorry = this.config.lorriesPerHour > 0 ? WAREHOUSE.firstLorry : Infinity;
    this.warnedAboutStock = false;
    this.carPark = new CarPark(seed, this.conditions);
    this.forecourt = new Forecourt(seed, this.carPark, {
      crisis: this.config.event === StoreEvent.PetrolCrisis,
      limit: this.config.fuelLimit,
    });
    this.planArrivals();
  }

  /** Advances by any amount of simulated time, in fixed ticks. Stops at the end of the run. */
  advance(seconds: number): void {
    this.pendingSeconds += seconds;
    while (this.pendingSeconds >= STEP_SECONDS - 1e-9 && !this.finished) {
      this.pendingSeconds -= STEP_SECONDS;
      this.tick();
    }
    if (this.finished) this.pendingSeconds = 0;
  }

  spawnCustomer(id = ++this.planned, delay = 0): Customer {
    this.spawned++;
    const customer = new Customer({
      id,
      seed: this.config.seed,
      map: this.map,
      enteredAt: this.clock,
      conditions: this.setOffIn.get(id) ?? this.conditions,
      scarcity: 1 - this.toiletRollFill(),
      delay,
    });
    this.setOffIn.delete(id);
    this.customers.push(customer);
    if (customer.mobility !== Mobility.OnFoot) this.totals.mobilityCustomers++;
    this.events.emit('customerEntered', { id: customer.id, profile: customer.profile });
    const lane = this.chooseCheckout(customer);
    customer.glanceFromDoor(lane.line.estimateWait(), lane.queue.length, this);
    return customer;
  }

  /** Picks the lane with the lowest perceived cost: waiting, service, walking and reluctance. */
  chooseCheckout(customer: Customer): Checkout {
    const items = customer.basket.length;
    const open = this.checkouts.filter((checkout) => checkout.accepting);
    const manned = open.filter((checkout) => checkout.kind === CheckoutKind.Manned);
    const tillsOnly = items > SELF_CHECKOUT_ITEM_LIMIT || customer.tillsOnly;
    const options = tillsOnly && manned.length > 0 ? manned : open;
    return options.reduce((best, option) =>
      this.laneCost(customer, option) < this.laneCost(customer, best) ? option : best,
    );
  }

  tillStaging(customer: Customer): Point | null {
    const tills = this.checkouts.filter(
      (checkout) => checkout.accepting && checkout.kind === CheckoutKind.Manned,
    );
    if (tills.length === 0) return null;
    const best = tills.reduce((a, b) =>
      this.laneCost(customer, b) < this.laneCost(customer, a) ? b : a,
    );
    return best.line.slot(best.queue.length);
  }

  reportGaveUp(customer: Customer, checkout: Checkout): void {
    this.totals.gaveUpSelf++;
    const who = MOBILITY_NAMES[customer.mobility];
    this.notice(`${who} gave up on self-checkout ${checkout.lane + 1} and went to a till`);
  }

  quickerLane(customer: Customer, remaining: number): Checkout | null {
    const line = customer.checkout?.line;
    const tillsOnly = customer.basket.length > SELF_CHECKOUT_ITEM_LIMIT || customer.tillsOnly;
    const options = this.checkouts.filter(
      (checkout) =>
        checkout.accepting &&
        checkout.line !== line &&
        (!tillsOnly || checkout.kind === CheckoutKind.Manned),
    );
    if (options.length === 0) return null;
    const costs = options.map((checkout) => ({
      checkout,
      cost: this.laneCost(customer, checkout),
    }));
    const best = costs.reduce((a, b) => (b.cost < a.cost ? b : a));
    return best.cost < remaining - QUEUE.switchGain ? best.checkout : null;
  }

  walkedOut(customer: Customer, why: WalkOut): void {
    if (why === WalkOut.Balked) this.totals.balked++;
    if (why === WalkOut.Reneged) this.totals.reneged++;
    if (why === WalkOut.TurnedRound) {
      // They never picked anything up, but everything they came for is a sale lost.
      this.totals.turnedRound++;
      this.totals.walkedOutValue += customer.basket.reduce((sum, item) => sum + item.price, 0);
    }
    this.leaveShopping(customer);
  }

  /**
   * The oldest go-back that nobody is dealing with yet, and any others close to it that fit in the
   * same cage, as a job for whoever claims them.
   */
  claimGoBack(): GoBackRun | null {
    const first = this.goBacks.find((each) => !each.claimed);
    if (!first) return null;
    const distance = ({ position }: GoBack): number =>
      Math.hypot(position.x - first.position.x, position.y - first.position.y);
    const nearby = this.goBacks
      .filter((each) => !each.claimed && each !== first && distance(each) <= GO_BACKS.gatherWithin)
      .sort((a, b) => distance(a) - distance(b));
    const batch = [first];
    let items = first.items.length;
    for (const each of nearby) {
      if (items + each.items.length > GO_BACKS.cageItems) continue;
      batch.push(each);
      items += each.items.length;
    }
    return new GoBackRun(batch, this.stockroom, {
      returned: (items) => {
        this.totals.itemsReturned += items;
      },
      binned: (items, cost) => {
        this.totals.itemsBinned += items;
        this.totals.binnedCost += cost;
      },
    });
  }

  /** Whatever somebody had picked up stays on the floor where they stood, for staff to clear. */
  private leaveShopping(customer: Customer): void {
    this.totals.walkedOutValue += customer.picked.reduce((sum, item) => sum + item.price, 0);
    if (customer.picked.length === 0) return;
    const trolley = customer.profile === CustomerProfile.Bulk;
    this.goBacks.push(
      new GoBack(
        ++this.totals.goBacks,
        this.map.besidePoint(customer.position),
        [...customer.picked],
        trolley,
        this.clock,
      ),
    );
    if (trolley) this.notice('A shopper walked out and left a full trolley behind');
  }

  /** Perceived cost of a lane in seconds: waiting, service, walking and reluctance. */
  private laneCost(customer: Customer, checkout: Checkout): number {
    const items = customer.basket.length;
    const { x, y } = checkout.line.slot(checkout.queue.length);
    const walk = Math.hypot(x - customer.position.x, y - customer.position.y) / customer.speed;
    const reluctance =
      checkout.kind === CheckoutKind.Self
        ? PROFILES[customer.profile].selfCheckoutReluctance +
          MOBILITY[customer.mobility].reluctance +
          this.conditions.reluctance
        : 0;
    return checkout.line.estimateWait() + checkout.estimateService(items) + walk + reluctance;
  }

  claimCourier(): Courier | null {
    // The collection desk is the order team's, when there is one.
    if (this.orderStaff.length > 0) return null;
    const next = this.couriers
      .filter((courier) => courier.isAtCounter && !courier.claimed)
      .reduce<Courier | null>(
        (best, each) => (best && best.waited >= each.waited ? best : each),
        null,
      );
    if (!next) return null;
    const oldest = this.helpRequests[0];
    if (oldest && this.clock - oldest.raisedAt > next.waited) return null;
    next.claimed = true;
    return next;
  }

  orderCollected(courier: Courier): void {
    const { ticket } = courier;
    if (ticket) {
      courier.order.splice(0, courier.order.length, ...ticket.picked);
      ticket.state = OrderState.Collected;
    }
    courier.leave(this.map, true);
  }

  claimHandover(): Courier | null {
    const ready = this.couriers.filter(
      (courier) =>
        courier.isAtCounter && !courier.claimed && courier.ticket?.state === OrderState.Ready,
    );
    if (ready.length === 0) return null;
    const next = ready.reduce((best, each) => (best.waited >= each.waited ? best : each));
    next.claimed = true;
    return next;
  }

  shelvedAt(item: CatalogItem): Category {
    return this.map.hasFoodToGo ? item.category : (item.elsewhere ?? item.category);
  }

  putBack(items: readonly CatalogItem[]): void {
    for (const item of items) {
      const shelf = this.map.shelves.find(
        (each) => each.category === this.shelvedAt(item) && each.stock <= STOCK.shelfCapacity - 1,
      );
      if (shelf) shelf.stock++;
    }
  }

  reportRow(customer: Customer, checkout: Checkout): void {
    this.totals.rows++;
    this.events.emit('row', { customer: customer.id, lane: checkout.lane });
    this.notice(`Angry customer at lane ${checkout.lane + 1}: “${grievance(customer)}”`);
  }

  upsetCashier(checkout: Checkout): void {
    const cashier = this.cashiers.find((each) => each.checkout === checkout);
    const open = this.checkouts.filter((each) => each.accepting).length;
    // Somebody has to stay. If the lane is closing anyway, they get away soon enough.
    if (cashier?.state !== CashierState.OnTill || open < 2) return;
    cashier.walkAway(randomRange(this.temperRng, ...ANGER.coolOff));
    this.staffUpset(`The cashier on lane ${checkout.lane + 1}`);
  }

  canWalkAway(guardian: Guardian): boolean {
    return this.guardians.some(
      (each) => each !== guardian && each.state !== GuardianState.CoolingOff,
    );
  }

  staffUpset(who: string): void {
    this.totals.staffUpset++;
    this.notice(`${who} has had enough and needs a few minutes`);
  }

  claimHelp(): HelpRequest | null {
    const request = this.helpRequests.shift();
    if (!request) return null;
    request.claimed = true;
    return request;
  }

  get hasSecurity(): boolean {
    return this.securityGuards.length > 0;
  }

  claimSuspect(): HelpRequest | null {
    const request = this.checkouts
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
    this.totals.caught++;
    this.notice(`${thief.kind} stopped, stock recovered. Police called`);
  }

  findFreeMachine(rng: Rng): Checkout | null {
    const free = this.checkouts.filter(
      ({ kind, current }) => kind === CheckoutKind.Self && current === null,
    );
    return free.length > 0 ? randomChoice(rng, free) : null;
  }

  findShopper(rng: Rng): Customer | null {
    const browsing = this.customers.filter(({ state }) => state === CustomerState.Browsing);
    return browsing.length > 0 ? randomChoice(rng, browsing) : null;
  }

  callPoliceTo(request: HelpRequest): boolean {
    const customer = request.checkout.current;
    if (request.reason !== HelpReason.Suspicion || !request.securityPresent) return false;
    if (!customer?.needsPolice()) return false;
    this.suspects.push(request);
    this.notice(`Police called to self-checkout ${request.checkout.lane + 1}`);
    return true;
  }

  nextPoliceMatter(): PoliceMatter | null {
    const thief = this.heldThief();
    if (thief) return thiefMatter(thief);
    const request = this.suspects.shift();
    const customer = request?.checkout.current;
    if (!request || !customer) return null;
    this.totals.policeAtCheckout++;
    return suspectMatter(request, customer, this.policeRng);
  }

  private heldThief(): Thief | null {
    return this.thieves.find((thief) => thief.state === ThiefState.Held) ?? null;
  }

  raiseAlarm(thief: Thief): void {
    this.events.emit('alarm', { thief: thief.id, kind: thief.kind });
    this.notice(
      thief.kind === ThiefKind.TrolleyDash
        ? `Trolley dash! ${thief.items} items heading for the door`
        : 'Shoplifter spotted',
    );
  }

  chanceOfNotice(position: Point): number {
    const isNear = (other: Point): boolean =>
      Math.hypot(other.x - position.x, other.y - position.y) < 7;
    const staffNearby =
      this.securityGuards.some((guard) => isNear(guard.position)) ||
      this.restockers().some((worker) => isNear(worker.position)) ||
      this.warehouseWorkers.some((worker) => worker.job && isNear(worker.position));
    return (
      THEFT.noticedByChance +
      (this.hasSecurity ? THEFT.noticedOnCamera : 0) +
      (staffNearby ? THEFT.noticedByNearbyStaff : 0)
    );
  }

  takeStock(shelf: Tile, wanted: number): number {
    let found = 0;
    const takeFrom = (tile: Tile): void => {
      const taken = Math.min(wanted - found, Math.floor(tile.stock));
      tile.stock -= taken;
      found += taken;
    };
    takeFrom(shelf);
    if (found < wanted) {
      // Look along the rest of the department, nearest shelves first.
      const distance = (tile: Tile): number =>
        Math.abs(tile.x - shelf.x) + Math.abs(tile.y - shelf.y);
      this.map.shelves
        .filter((tile) => tile.category === shelf.category && tile.stock >= 1)
        .sort((a, b) => distance(a) - distance(b))
        .forEach(takeFrom);
    }
    return found;
  }

  reportMissing(value: number): void {
    this.totals.missedSales += value;
  }

  speedAt({ x, y }: Point): number {
    let speed = 1;
    for (const each of this.obstructions) {
      if (Math.hypot(each.x - x, each.y - y) < each.radius) speed = Math.min(speed, each.speed);
    }
    return speed * this.crowdingAt(x, y);
  }

  /** People have to squeeze past each other where it is busy. */
  private crowdingAt(x: number, y: number): number {
    const column = Math.round(x);
    const row = Math.round(y);
    let others = -1;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        others += this.crowd.get((row + dy) * this.map.width + column + dx) ?? 0;
      }
    }
    return Math.max(PACE.slowest, 1 - Math.max(0, others - PACE.crowd) * PACE.perPerson);
  }

  /** The warehouse team fill shelves between lorries, whoever is on the tills. */
  claimShelfRestock(): RestockRun | null {
    return this.planRestock();
  }

  claimGuardianJob(): StaffJob | null {
    const busy = this.guardians.filter((guardian) => guardian.run).length;
    // Somebody stays with the machines, unless there is only one guardian to do everything.
    if (busy > 0 && busy >= this.guardians.length - 1) return null;
    return this.claimGoBack() ?? (this.cashiers.length > 0 ? null : this.planRestock());
  }

  getStats(): StoreStats {
    const { totals } = this;
    const hours = this.clock / 3600;
    const self = this.laneStats(CheckoutKind.Self);
    const manned = this.laneStats(CheckoutKind.Manned);

    // Money is counted when a customer finishes paying, not when they reach the door.
    let revenue = totals.revenue + totals.deliveryRevenue;
    let shrinkage = totals.shrinkage + totals.stolen;
    let queuing = 0;
    for (const customer of this.customers) {
      if (customer.state === CustomerState.Queuing) queuing++;
      const paid =
        customer.state === CustomerState.Leaving || customer.state === CustomerState.AtGate;
      if (!paid) continue;
      revenue += customer.grossRevenue;
      shrinkage += customer.shrinkageCost;
    }

    const { cashierRestocking, guardianRestocking } = totals;
    const guardianCost =
      (this.guardians.length * hours - guardianRestocking / 3600) * ECONOMICS.guardianPerHour;
    const fillers = this.warehouseWorkers.filter((worker) => worker.onShopFloor).length;
    const shopFloorCost =
      (fillers * hours + (cashierRestocking + guardianRestocking) / 3600) *
      ECONOMICS.shopFloorPerHour;
    const securityCost = this.securityGuards.length * hours * ECONOMICS.securityPerHour;
    const warehouseCost =
      (this.warehouseWorkers.length - fillers) * hours * ECONOMICS.warehousePerHour;
    const cashierCost =
      (manned.lanes * hours - cashierRestocking / 3600) * ECONOMICS.cashierPerHour;
    const forecourtCost = this.forecourt.wages;
    const ordersCost = this.orderStaff.length * hours * ECONOMICS.shopFloorPerHour;
    const laborCost =
      cashierCost +
      shopFloorCost +
      guardianCost +
      securityCost +
      warehouseCost +
      ordersCost +
      forecourtCost;
    const fuel = this.forecourt.stats();
    const fuelMargin = fuel.litres * FUEL.marginPerLitre;
    const equipmentCost = self.lanes * hours * ECONOMICS.selfCheckoutPerHour;
    const commission = totals.deliveryRevenue * ECONOMICS.deliveryCommission;
    const served = totals.departed - totals.abandoned;

    return {
      clockSeconds: this.clock,
      finished: this.finished,
      totalCustomers: this.spawned,
      customersInStore: this.customers.length,
      customersServed: served,
      customersAbandoned: totals.abandoned,
      customersQueuing: queuing,
      avgTimeInStore: average(totals.timeInStore, totals.departed),
      avgQueueSeconds: average(totals.queueSeconds, totals.departed),
      totalRevenue: revenue,
      totalLaborCost: laborCost,
      totalGuardianCost: guardianCost,
      totalSecurityCost: securityCost,
      totalWarehouseCost: warehouseCost,
      totalEquipmentCost: equipmentCost,
      totalCommission: commission,
      totalShrinkage: shrinkage,
      netProfit:
        revenue * ECONOMICS.grossMargin -
        laborCost -
        equipmentCost -
        shrinkage -
        commission -
        totals.binnedCost +
        fuelMargin,
      interventions: this.guardians.reduce((sum, guardian) => sum + guardian.interventions, 0),
      shelfFill:
        this.map.shelves.reduce((sum, shelf) => sum + shelf.stock, 0) /
        (this.map.shelves.length * STOCK.shelfCapacity),
      stockroomFill: this.stockroom.fill('ambient'),
      freezerFill: this.stockroom.fill('frozen'),
      spills: totals.spills,
      spillsMopped: totals.spillsMopped,
      lorriesUnloaded: totals.lorries,
      missedSales: totals.missedSales,
      wages: {
        tills: cashierCost,
        shopFloor: shopFloorCost,
        guardians: guardianCost,
        security: securityCost,
        warehouse: warehouseCost,
        orders: ordersCost,
        forecourt: forecourtCost,
      },
      traffic: {
        parked: this.carPark.parked,
        avgDelaySeconds: average(this.carPark.delaySeconds, this.carPark.parked),
        waiting: this.carPark.waitingForSpace,
        turnedAway: this.carPark.turnedAway,
        tookBus: this.carPark.tookBus,
        tookTaxi: this.carPark.tookTaxi,
      },
      toiletRollFill: this.toiletRollFill(),
      staff: {
        onTills: this.cashiers.filter((each) => each.checkout.staffed).length,
        restocking: this.restockers().length,
        onBreak: this.cashiers.filter(
          ({ state }) => state === CashierState.OnBreak || state === CashierState.GoingOnBreak,
        ).length,
      },
      security: {
        thieves: totals.thieves,
        caught: totals.caught,
        escaped: totals.escaped,
        stolen: totals.stolen,
        suspects: totals.suspects,
        wronglySuspected: totals.wronglySuspected,
        policeVisits: totals.policeVisits,
        policeAtCheckout: totals.policeAtCheckout,
        scaredOff: totals.scaredOff,
        cutShort: totals.cutShort,
        lostToAlarm: totals.lostToAlarm,
      },
      deliveries: {
        couriers: totals.couriers,
        collected: totals.collected,
        cancelled: totals.cancelled,
        waiting: this.couriers.filter((each) => each.isWaiting).length,
        avgWaitSeconds: average(totals.courierWait, totals.collected + totals.cancelled),
        revenue: totals.deliveryRevenue,
        inProgress: this.orders.filter(
          (each) => each.placedAt <= this.clock && each.isOpen && each.state !== OrderState.Ready,
        ).length,
        ready: this.orders.filter((each) => each.state === OrderState.Ready).length,
        itemsMissing: totals.orderItemsMissing,
        avgReadySeconds: average(totals.orderReadySeconds, totals.ordersReady),
      },
      tempers: {
        rows: totals.rows,
        stormedOut: totals.stormedOut,
        staffUpset: totals.staffUpset,
      },
      mood: {
        inStore:
          this.customers.length === 0
            ? null
            : this.customers.reduce((sum, customer) => sum + customer.mood, 0) /
              this.customers.length,
        leaving: totals.departed === 0 ? null : totals.moodOnLeaving / totals.departed,
        wontReturn: totals.wontReturn,
      },
      walkOuts: {
        balked: totals.balked,
        reneged: totals.reneged,
        turnedRound: totals.turnedRound,
        switched:
          totals.switched + this.customers.reduce((sum, customer) => sum + customer.switches, 0),
        value: totals.walkedOutValue,
        goBacks: totals.goBacks,
        onFloor: this.goBacks.length,
        itemsReturned: totals.itemsReturned,
        itemsBinned: totals.itemsBinned,
        binnedCost: totals.binnedCost,
        staffSeconds: totals.goBackSeconds,
        futureSpendLost: totals.futureSpendLost,
      },
      fuel,
      day: {
        timeOfDay: this.timeOfDay,
        phase: this.phase,
        queuedAtOpening: this.carPark.longestLine,
        lockedOut: totals.lockedOut,
        cutShortAtClosing: totals.closingCutShort,
      },
      access: {
        customers: totals.mobilityCustomers,
        gaveUp: totals.gaveUpSelf,
        helped: totals.reachHelp,
      },
      lanes: { [CheckoutKind.Self]: self, [CheckoutKind.Manned]: manned },
    };
  }

  /** Sets the zoom, keeping the world point under `anchor` (a screen position) where it is. */
  zoomTo(zoom: number, anchor: Point, viewport: Viewport): void {
    const before = screenToWorld(anchor, this.camera, viewport);
    this.camera.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const after = screenToWorld(anchor, this.camera, viewport);
    this.centreOn({
      x: this.camera.x + before.x - after.x,
      y: this.camera.y + before.y - after.y,
    });
  }

  /** Moves the camera by a drag measured in screen pixels. */
  panBy(dx: number, dy: number): void {
    this.centreOn({
      x: this.camera.x - dx / this.camera.zoom,
      y: this.camera.y - dy / this.camera.zoom,
    });
  }

  /** Points the camera at a world position, never further out than the edge of the site. */
  centreOn(world: Point): void {
    const tile = unproject(world);
    const x = clamp(tile.x, SITE.left, SITE.right);
    const y = clamp(tile.y, SITE.top, SITE.bottom);
    const inside = x === tile.x && y === tile.y;
    Object.assign(this.camera, inside ? { x: world.x, y: world.y } : project(x, y));
  }

  private tick(): void {
    this.ticks++;
    this.changeWeather();
    this.planArrivals();
    this.carPark.waitOutside = this.timeOfDay < this.config.opensAt * 3600;
    this.announceClosing();
    for (const { id, delay } of this.carPark.takeArrivals()) {
      const courier = this.expectedCouriers.get(id);
      this.expectedCouriers.delete(id);
      if (courier) this.admitCourier(courier);
      else if (this.isClosed) this.lockOut(id);
      else this.spawnCustomer(id, delay);
    }
    const lost = this.carPark.takeLost();
    for (const id of lost) {
      this.expectedCouriers.delete(id);
      this.setOffIn.delete(id);
    }
    this.reportTurnedAway();
    while (this.clock >= this.nextThief) {
      const rng = createRng(Math.floor(this.theftRng() * 2 ** 32));
      if (this.isOpen) this.thieves.push(new Thief(++this.totals.thieves, rng, this.map));
      this.nextThief += this.thiefGap();
    }
    if (this.ticks % Math.round(1 / STEP_SECONDS) === 0) {
      this.manageCashiers();
      this.reportSoldOut();
      for (const worker of this.restockers()) {
        if (worker instanceof Guardian) this.totals.guardianRestocking++;
        else this.totals.cashierRestocking++;
        if (worker.run instanceof GoBackRun) this.totals.goBackSeconds++;
      }
      for (const worker of this.warehouseWorkers) {
        if (worker.job instanceof GoBackRun) this.totals.goBackSeconds++;
      }
    }
    this.findObstructions();
    for (const customer of this.customers) customer.update(STEP_SECONDS, this);
    for (const checkout of this.checkouts) checkout.update(STEP_SECONDS, this);
    for (const guardian of this.guardians) guardian.update(STEP_SECONDS, this);
    this.goBacks = this.goBacks.filter((goBack) => !goBack.collected);
    this.manageLorry();
    while (this.clock >= this.nextSpill) {
      this.spills.push({
        ...randomFloor(this.spillRng, this.map),
        id: ++this.totals.spills,
        claimed: false,
      });
      this.nextSpill += this.spillGap();
    }
    for (const worker of this.warehouseWorkers) worker.update(STEP_SECONDS, this);
    this.assignCollectionSlots();
    for (const courier of this.couriers) courier.update(STEP_SECONDS, this);
    const pickers = this.orderStaff.length - 1;
    for (const member of this.orderStaff) member.update(STEP_SECONDS, this, pickers);
    this.gate?.update(STEP_SECONDS);
    for (const cashier of this.cashiers) cashier.update(STEP_SECONDS, this.map);
    for (const thief of this.thieves) thief.update(STEP_SECONDS, this);
    this.managePolice();
    for (const guard of this.securityGuards) guard.update(STEP_SECONDS, this);
    this.recordEscapes();
    this.recordDepartures();
    this.recordCouriers();
    this.forecourt.update(STEP_SECONDS, this.clock);
    this.carPark.update(STEP_SECONDS, this.clock);
    if (this.finished) this.events.emit('finished', this.getStats());
  }

  get weather(): Sky {
    const { from, weather: now } = this.spells[this.spell];
    const before = this.spells[this.spell - 1]?.weather ?? now;
    const next = this.spells[this.spell + 1];
    const since = this.clock - from;
    return {
      now,
      before,
      sky: before === now ? 1 : clamp(since / FORECAST.fade, 0, 1),
      ground: before === now ? 1 : clamp(since / FORECAST.ground, 0, 1),
      next: next ? { weather: next.weather, inSeconds: next.from - this.clock } : null,
    };
  }

  private changeWeather(): void {
    const next = this.spells[this.spell + 1];
    if (!next || this.clock < next.from) return;
    this.spell++;
    this.conditions = conditionsFor({ ...this.config, weather: next.weather });
    this.carPark.conditions = this.conditions;
    this.notice(WEATHER_NEWS[next.weather]);
  }

  /** The floor by the door stays wet until the ground outside has dried. */
  private floorIsWet(): boolean {
    const { before, ground } = this.weather;
    return this.conditions.wetFloor || (ground < 1 && WEATHERS[before].wetFloor === true);
  }

  /** Lets people outside know when they are due, early enough to drive here. */
  private planArrivals(): void {
    const horizon = this.clock + OUTSIDE.notice;
    while (this.nextArrival <= horizon) {
      const at = this.nextArrival;
      const id = ++this.planned;
      const { profiles } = this.conditions;
      const lunch = lunchAt(runStart(this.config) + at);
      const conditions: Conditions = {
        ...this.conditions,
        profiles: { ...profiles, [CustomerProfile.Lunch]: profiles[CustomerProfile.Lunch] * lunch },
      };
      this.setOffIn.set(id, conditions);
      this.carPark.expect(
        { id, profile: profileOf(this.config.seed, id, conditions), at },
        this.clock,
      );
      this.nextArrival += this.arrivalGap(at);
    }
    const start = runStart(this.config);
    while (this.nextCourier <= horizon) {
      const at = this.nextCourier;
      // Orders are only collected while the store is open.
      if (start + at >= this.config.closesAt * 3600) {
        this.nextCourier = Infinity;
        break;
      }
      if (start + at < this.config.opensAt * 3600) {
        this.nextCourier = TRADING.before + this.courierGap();
        continue;
      }
      // Negative, so that they are never mistaken for a customer.
      const id = -++this.courierCount;
      const courier = new Courier(id, createRng(Math.floor(this.deliveryRng() * 2 ** 32)));
      this.nextCourier += this.courierGap();
      if (this.orderStaff.length === 0) {
        this.dispatched.push({ courier, at });
        continue;
      }
      // With staff to pick it, the order comes in first and the courier follows.
      const arrives = at + randomRange(this.deliveryRng, ...DELIVERY.lead);
      if (start + arrives >= this.config.closesAt * 3600) continue;
      courier.ticket = new AppOrder(id, courier.order, at);
      this.orders.push(courier.ticket);
      this.dispatched.push({ courier, at: arrives });
    }
    const due = this.dispatched.filter((each) => each.at <= horizon);
    this.dispatched = this.dispatched.filter((each) => each.at > horizon);
    for (const { courier, at } of due) {
      this.expectedCouriers.set(courier.id, courier);
      this.carPark.expect(
        { id: courier.id, profile: null, vehicle: courier.vehicle, at },
        this.clock,
      );
    }
  }

  spillMopped(spill: Spill): void {
    this.spills = this.spills.filter((each) => each !== spill);
    this.totals.spillsMopped++;
  }

  private spillGap(): number {
    return randomExponential(this.spillRng, 3600 / WAREHOUSE.spillsPerHour);
  }

  /** One lorry at a time: the next only sets off once the dock is clear. */
  private manageLorry(): void {
    const { lorry } = this;
    if (!lorry) {
      if (this.clock < this.nextLorry - WAREHOUSE.notice) return;
      const due = this.clock + WAREHOUSE.notice;
      this.lorry = new LorryVisit(due);
      this.nextLorry = due + (3600 / this.config.lorriesPerHour) * this.conditions.lorryGap;
      this.carPark.sendLorry();
      return;
    }
    if (!lorry.docked && this.clock >= lorry.due && this.carPark.lorryIsIn) {
      lorry.docked = true;
      this.warnedAboutStock = false;
      this.restockRationed();
      this.notice(`Lorry at the stockroom with ${lorry.toUnload} pallets`);
    }
    if (lorry.isFinished) {
      this.totals.lorries++;
      this.lorry = null;
      this.carPark.lorryLeaves();
      this.notice('Lorry unloaded, leaving with the empties');
    }
  }

  /** In panic buying, suppliers send only a little of what everybody is hoarding. */
  private restockRationed(): void {
    if (this.config.event !== StoreEvent.PanicBuying) return;
    for (const [category, items] of Object.entries(PANIC.shortSupply) as [Category, number][]) {
      this.stockroom.scarce.set(category, (this.stockroom.scarce.get(category) ?? 0) + items);
    }
  }

  private admitCourier(courier: Courier): void {
    this.totals.couriers++;
    if (courier.ticket) {
      this.couriers.push(courier);
      return;
    }
    // With no order team, orders are picked off-screen before the courier gets here.
    const picked = courier.order.filter((item) => {
      const category = this.map.hasFoodToGo ? item.category : (item.elsewhere ?? item.category);
      const shelf = this.map.shelves.find((each) => each.category === category);
      const found = shelf !== undefined && this.takeStock(shelf, 1) === 1;
      if (!found) this.reportMissing(item.price);
      return found;
    });
    if (picked.length === 0) {
      this.totals.cancelled++;
      this.notice('Delivery order cancelled: everything had sold out');
      this.carPark.left({ id: courier.id, profile: null }, { items: 0 });
      return;
    }
    courier.order.splice(0, courier.order.length, ...picked);
    this.couriers.push(courier);
  }

  /** Everybody gets the best free place at the collection point, in order of arrival. */
  private assignCollectionSlots(): void {
    const present = this.couriers.filter(
      ({ state }) => state === CourierState.Arriving || state === CourierState.Waiting,
    );
    const taken = new Set(present.map((each) => each.slot));
    for (const courier of present) {
      if (courier.claimed) continue;
      const best = firstFree(taken);
      if (courier.slot >= 0 && courier.slot <= best) continue;
      // Once at the counter there is no reason to shuffle along it.
      if (courier.slot >= 0 && courier.slot < LAYOUT.collection.staff.length) continue;
      taken.delete(courier.slot);
      taken.add(best);
      courier.takeSlot(best, this.map);
    }
  }

  private recordCouriers(): void {
    for (const courier of this.couriers) {
      // Everything on the order had sold out, so there is nothing to wait for.
      if (courier.isWaiting && courier.ticket?.state === OrderState.Cancelled) {
        courier.leave(this.map, false);
      }
    }
    const gone = this.couriers.filter((each) => each.state === CourierState.Gone);
    if (gone.length === 0) return;
    this.couriers = this.couriers.filter((each) => each.state !== CourierState.Gone);
    for (const courier of gone) {
      this.totals.courierWait += courier.waited;
      const { ticket } = courier;
      if (ticket) {
        this.totals.orderItemsMissing += ticket.missing;
        if (ticket.readyAt !== null) {
          this.totals.orderReadySeconds += ticket.readyAt - ticket.placedAt;
          this.totals.ordersReady++;
        }
        this.orders = this.orders.filter((each) => each !== ticket);
      }
      if (courier.collected) {
        this.totals.collected++;
        this.totals.deliveryRevenue += courier.orderValue;
      } else {
        this.totals.cancelled++;
        this.cancelOrder(courier);
        this.notice(
          `Courier gave up after ${Math.round(courier.waited / 60)} min: order cancelled`,
        );
      }
      this.carPark.left(
        { id: courier.id, profile: null },
        { bag: courier.collected, items: courier.collected ? courier.order.length : 0 },
      );
    }
  }

  /** The goods go back on the shelves, unless whoever is picking or packing them sees to it. */
  private cancelOrder({ order, ticket }: Courier): void {
    if (!ticket) {
      this.putBack(order);
      return;
    }
    const held = this.orderStaff.some((member) => member.order === ticket);
    if (!held && ticket.state !== OrderState.Cancelled) this.putBack(ticket.picked);
    ticket.state = OrderState.Cancelled;
  }

  private courierGap(): number {
    const { deliveriesPerHour } = this.config;
    return deliveriesPerHour === 0
      ? Infinity
      : randomExponential(
          this.deliveryRng,
          3600 / (deliveriesPerHour * this.conditions.deliveries),
        );
  }

  /** Decides who leaves their till for a break or to restock, keeping enough lanes open. */
  private manageCashiers(): void {
    const count = this.cashiers.length;
    const onTill = this.cashiers.filter((each) => each.state === CashierState.OnTill);
    // A lone cashier can only leave if there are self-checkouts, which there then always are.
    const minimum = count === 1 ? 0 : Math.ceil(count * STAFF.minimumOpen);
    let spare = onTill.length - minimum;
    if (spare <= 0) return;

    const due = onTill.find((each) => each.isDueBreak(this.clock));
    if (due) {
      due.startBreak();
      spare--;
    }
    const waiting = this.goBacks.find(
      (each) => !each.claimed && this.clock - each.droppedAt >= GO_BACKS.cashierAfter,
    );
    // One spare till is kept back, so that go-backs never hold up anybody's break.
    const goBack = spare > 1 && waiting ? this.claimGoBack() : null;
    if (goBack) {
      onTill
        .filter((each) => each !== due)
        .reduce((best, each) =>
          each.checkout.queue.length < best.checkout.queue.length ? each : best,
        )
        .startRestocking(goBack);
      spare--;
    }
    const queuing = onTill.reduce((sum, each) => sum + each.checkout.queue.length, 0);
    const urgent = Math.min(...this.departmentFill().values()) < STOCK.urgentBelow;
    const busy = queuing > onTill.length * STAFF.longQueue;
    if (spare <= 0 || (busy && !urgent)) return;
    const low = this.lowShelves().length;
    const restocking = this.cashiers.filter((each) => each.run).length;
    if (restocking >= Math.ceil(low / STOCK.lowShelvesPerPerson)) return;
    const run = this.planRestock();
    if (!run) return;
    onTill
      .filter((each) => each !== due)
      .reduce((best, each) =>
        each.checkout.queue.length < best.checkout.queue.length ? each : best,
      )
      .startRestocking(run);
  }

  /** Warns shoppers before closing, then shuts the doors and sends everybody to the tills. */
  private announceClosing(): void {
    const closing = this.config.closesAt * 3600;
    const now = this.timeOfDay;
    if (this.closing === 'open' && now >= closing - TRADING.announce) {
      this.closing = 'announced';
      this.notice(`The store closes in ${Math.round(TRADING.announce / 60)} minutes`);
    }
    if (this.closing !== 'closed' && now >= closing) {
      this.closing = 'closed';
      let lost = 0;
      for (const customer of this.customers) lost += customer.hurryForClosing();
      this.totals.missedSales += lost;
      this.totals.closingCutShort += lost;
      this.notice('The doors are shut: everybody still shopping heads for the tills');
    }
  }

  /** Somebody who turned up after closing finds the doors locked and goes home. */
  private lockOut(id: number): void {
    this.totals.lockedOut++;
    const conditions = this.setOffIn.get(id) ?? this.conditions;
    this.setOffIn.delete(id);
    const profile = profileOf(this.config.seed, id, conditions);
    this.carPark.left({ id, profile }, { trolley: false, bag: false, items: 0 });
  }

  /** Every few minutes at most, or it would drown out everything else. */
  private reportTurnedAway(): void {
    const { count, clock } = this.lastTurnedAway;
    const more = this.carPark.turnedAway - count;
    if (more === 0 || this.clock - clock < 180) return;
    this.lastTurnedAway = { count: this.carPark.turnedAway, clock: this.clock };
    this.notice(`${more} gave up queuing for the car park`);
  }

  private toiletRollFill(): number {
    const shelves = this.map.shelves.filter((each) => each.category === Category.ToiletRoll);
    const stock = shelves.reduce((sum, each) => sum + each.stock, 0);
    return stock / (shelves.length * STOCK.shelfCapacity);
  }

  /** Says so when a department sells out, and again only once it has been properly refilled. */
  private reportSoldOut(): void {
    const left = new Map<Tile['category'], number>();
    for (const { category, stock } of this.map.shelves) {
      left.set(category, (left.get(category) ?? 0) + Math.floor(stock));
    }
    for (const [category, stock] of left) {
      if (stock === 0 && !this.soldOut.has(category)) {
        this.soldOut.add(category);
        this.notice(`${category} has sold out`);
      } else if (stock > STOCK.cageSize) {
        this.soldOut.delete(category);
      }
    }
  }

  private lowShelves(): Tile[] {
    const threshold = STOCK.shelfCapacity * STOCK.restockBelow;
    return this.map.shelves.filter((shelf) => !shelf.reserved && shelf.stock < threshold);
  }

  /** Share of each department's shelf space that is stocked or about to be. */
  private departmentFill(): Map<Tile['category'], number> {
    const sums = new Map<Tile['category'], { stock: number; shelves: number }>();
    for (const { category, stock, reserved } of this.map.shelves) {
      const sum = sums.get(category) ?? { stock: 0, shelves: 0 };
      sum.stock += reserved ? STOCK.shelfCapacity : stock;
      sum.shelves++;
      sums.set(category, sum);
    }
    return new Map(
      [...sums].map(([category, { stock, shelves }]) => [
        category,
        stock / (shelves * STOCK.shelfCapacity),
      ]),
    );
  }

  /**
   * Reserves the emptiest shelf in the department that is closest to selling out, and whatever
   * nearby could also do with filling up.
   */
  private planRestock(): RestockRun | null {
    const wanted = this.lowShelves();
    if (wanted.length === 0) return null;
    const low = wanted.filter(({ category }) => this.stockroom.has(category));
    if (low.length === 0) {
      if (!this.warnedAboutStock) this.notice('Nothing left in the stockroom to restock with');
      this.warnedAboutStock = true;
      return null;
    }
    const fill = this.departmentFill();
    const urgency = (shelf: Tile): number =>
      (fill.get(shelf.category) ?? 1) + shelf.stock / STOCK.shelfCapacity / 10;
    const first = low.reduce((best, each) => (urgency(each) < urgency(best) ? each : best));
    const distance = (tile: Tile): number =>
      Math.abs(tile.x - first.x) + Math.abs(tile.y - first.y);
    const nearby = this.map.shelves
      .filter(
        (shelf) =>
          !shelf.reserved &&
          shelf.category === first.category &&
          shelf.stock < STOCK.shelfCapacity * 0.75 &&
          distance(shelf) < 10,
      )
      .sort((a, b) => distance(a) - distance(b));
    const shelves: Tile[] = [];
    let space = 0;
    for (const shelf of nearby) {
      if (space >= STOCK.cageSize) break;
      shelves.push(shelf);
      space += STOCK.shelfCapacity - shelf.stock;
      shelf.reserved = true;
    }
    return new RestockRun(shelves, this.stockroom);
  }

  private restockers(): (Cashier | Guardian)[] {
    return [...this.cashiers, ...this.guardians].filter(
      (each) => each.run && (each instanceof Guardian || each.state === CashierState.Restocking),
    );
  }

  private findObstructions(): void {
    this.crowd.clear();
    for (const { state, position } of this.customers) {
      // Queues are orderly, so only people moving about and browsing get in the way.
      if (!IN_THE_AISLES.has(state)) continue;
      const tile = Math.round(position.y) * this.map.width + Math.round(position.x);
      this.crowd.set(tile, (this.crowd.get(tile) ?? 0) + 1);
    }
    this.obstructions = this.restockers()
      .filter((worker) => worker.run?.inTheWay)
      .map(({ position }) => ({ ...position, ...DISRUPTION.restocking }));
    for (const thief of this.thieves) {
      if (thief.isRunning || thief.state === ThiefState.Detained) {
        this.obstructions.push({ ...thief.position, ...DISRUPTION.incident });
      }
    }
    if (this.police?.state === PoliceState.Leaving) {
      this.obstructions.push({ ...this.police.officers[0].position, ...DISRUPTION.incident });
    }
    for (const { x, y } of this.spills) {
      this.obstructions.push({ x, y, ...DISRUPTION.spill });
    }
    for (const { position } of this.goBacks) {
      this.obstructions.push({ ...position, ...DISRUPTION.goBack });
    }
    if (this.floorIsWet()) {
      this.obstructions.push({ ...LAYOUT.entrance, ...DISRUPTION.wetFloor });
    }
    for (const customer of this.customers) {
      if (customer.rowing > 0) {
        this.obstructions.push({ ...customer.position, ...DISRUPTION.incident });
      }
    }
    for (const { help, spot } of this.checkouts) {
      if (help?.reason === HelpReason.Suspicion && help.securityPresent) {
        this.obstructions.push({ ...spot.stand, ...DISRUPTION.incident });
      }
    }
  }

  private managePolice(): void {
    if (!this.police) {
      if (!this.heldThief() && this.suspects.length === 0) return;
      const response = randomRange(this.policeRng, ...POLICE.response);
      this.police = new PoliceVisit(this.clock + response);
      this.carPark.expectPolice(this.police.arrivesAt);
      return;
    }
    const { police } = this;
    const before = police.state;
    police.update(STEP_SECONDS, this);
    this.alarmShoppers(police);
    if (police.state === before) return;
    if (before === PoliceState.OnTheWay) this.notice('Police have arrived');
    if (police.state !== PoliceState.Gone) return;
    this.totals.policeVisits++;
    this.carPark.policeLeave(police.custody.map(({ id }) => id));
    const count = police.custody.length;
    const taken = count === 1 ? 'a thief' : `${count} thieves`;
    this.notice(count === 0 ? 'Police have left' : `Police took ${taken} away`);
    this.police = null;
  }

  /** People who come across officers at work do not all carry on shopping. */
  private alarmShoppers({ officers, seenBy }: PoliceVisit): void {
    if (officers.length === 0) return;
    const { x, y } = officers[0].position;
    let left = 0;
    for (const customer of this.customers) {
      if (seenBy.has(customer.id)) continue;
      const { position } = customer;
      if (Math.hypot(position.x - x, position.y - y) > ALARM.radius) continue;
      seenBy.add(customer.id);
      const reaction = customer.takeFright(this.map);
      if (!reaction) continue;
      this.totals.lostToAlarm += reaction.lost;
      if (reaction.left) {
        left++;
        this.leaveShopping(customer);
      } else this.totals.cutShort++;
    }
    this.totals.scaredOff += left;
    if (left > 0) this.notice(`${left} alarmed by the police and walked out`);
  }

  private recordEscapes(): void {
    const gone = this.thieves.filter((thief) => thief.state === ThiefState.Gone);
    if (gone.length === 0) return;
    this.thieves = this.thieves.filter((thief) => thief.state !== ThiefState.Gone);
    for (const thief of gone) {
      if (thief.caught) continue;
      this.totals.escaped++;
      this.totals.stolen += thief.haul;
      const trolley = thief.kind === ThiefKind.TrolleyDash;
      this.carPark.thiefEscaped(thief.id, thief.door, { trolley, items: thief.items });
      if (thief.noticed)
        this.notice(`${thief.kind} got away with £${thief.haul.toFixed(0)} of stock`);
    }
  }

  private notice(text: string): void {
    this.events.emit('notice', { text, clock: this.clock });
  }

  private thiefGap(): number {
    return randomExponential(this.theftRng, 3600 / (THEFT.thievesPerHour * this.conditions.theft));
  }

  private recordDepartures(): void {
    const gone = this.customers.filter((customer) => customer.state === CustomerState.Gone);
    if (gone.length === 0) return;
    this.customers = this.customers.filter((customer) => customer.state !== CustomerState.Gone);
    for (const customer of gone) {
      const metrics = customer.metrics(this.clock);
      this.departures.push(metrics);
      this.totals.departed++;
      this.totals.timeInStore += metrics.timeInStore;
      this.totals.queueSeconds += metrics.queueSeconds;
      this.totals.revenue += metrics.grossRevenue;
      this.totals.shrinkage += metrics.shrinkageCost;
      this.totals.moodOnLeaving += metrics.mood;
      if (metrics.wontReturn) {
        this.totals.wontReturn++;
        this.totals.futureSpendLost += metrics.basketValue * RETURN_BUSINESS.visitsPerYear;
      }
      this.totals.switched += metrics.switches;
      if (metrics.servedBy) {
        this.totals.lanes[metrics.servedBy].served++;
        this.totals.lanes[metrics.servedBy].queueSeconds += metrics.queueSeconds;
      } else {
        this.totals.abandoned++;
      }
      if (customer.abandoned && customer.angry) this.totals.stormedOut++;
      // Anybody who walked out left their trolley behind.
      const trolley = customer.profile === CustomerProfile.Bulk && !customer.abandoned;
      const items = customer.abandoned ? 0 : customer.basket.length;
      this.carPark.left(customer, { trolley, bag: !trolley && items > 0, items });
      this.events.emit('customerLeft', metrics);
    }
  }

  /**
   * Seconds from `from` until the next customer arrives. Arrivals follow the footfall through the
   * day: candidates come at the busiest rate, and each is kept with the chance that the time of day
   * allows. Nobody new comes once the doors have shut.
   */
  private arrivalGap(from: number): number {
    const busiest = (this.config.customersPerMinute * this.conditions.arrivals) / 60;
    if (busiest <= 0) return Infinity;
    const start = runStart(this.config);
    let at = from;
    for (;;) {
      at += randomExponential(this.arrivalRng, 1 / busiest);
      const now = start + at;
      if (now >= this.config.closesAt * 3600) return Infinity;
      if (this.arrivalRng() < footfallAt(now, this.config)) return at - from;
    }
  }

  private laneStats(kind: CheckoutKind): LaneStats {
    const lanes = this.checkouts.filter((checkout) => checkout.kind === kind);
    const busy = lanes.reduce((sum, checkout) => sum + checkout.busySeconds, 0);
    const { served, queueSeconds } = this.totals.lanes[kind];
    return {
      lanes: lanes.length,
      served,
      avgQueueSeconds: average(queueSeconds, served),
      utilisation: average(busy, lanes.length * this.clock),
    };
  }
}
