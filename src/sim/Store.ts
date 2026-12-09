import {
  ANGER,
  DEFAULT_CONFIG,
  LANE_COUNT,
  OUTSIDE,
  STAFF,
  STEP_SECONDS,
  STOCK,
  TRADING,
} from '../data';
import { TileMap } from '../tileMap';
import type { Tile } from '../tileMap';
import { EventEmitter, createRng, project, randomChoice, randomRange } from '../utils';
import type { Rng } from '../utils';
import { CarPark } from './CarPark';
import { Cashier } from './Cashier';
import { MannedCheckout, QueueLine, SelfCheckout } from './Checkout';
import type { Checkout, CheckoutWorld, HelpRequest } from './Checkout';
import type { Conditions } from './conditions';
import type { Courier, CourierWorld } from './Courier';
import { Customer } from './Customer';
import type { CustomerWorld } from './Customer';
import { runStart } from './day';
import { Forecourt } from './Forecourt';
import type { GoBack } from './GoBack';
import { GoBackRun } from './GoBack';
import { Guardian } from './Guardian';
import type { GuardianWorld } from './Guardian';
import type { StaffJob } from './jobs';
import type { AppOrder, OrderStaff } from './Orders';
import type { PoliceVisit } from './Police';
import { ReceiptGate } from './ReceiptGate';
import { Stockroom } from './Stockroom';
import type { LorryVisit, Spill, WarehouseWorker } from './Stockroom';
import type { SecurityGuard } from './SecurityGuard';
import type { Thief } from './Thief';
import { MOBILITY_NAMES, grievance } from './thoughts';
import { Arrivals } from './store/Arrivals';
import { BackOfHouse } from './store/BackOfHouse';
import * as camera from './store/camera';
import { LiveContext } from './store/context';
import { Crowding } from './store/Crowding';
import { GoBackPile } from './store/GoBackPile';
import * as lanes from './store/laneChoice';
import { recordDeparture } from './store/ledger';
import { OrderDesk } from './store/OrderDesk';
import { Security } from './store/Security';
import { sanitise } from './store/settings';
import { Shelves } from './store/Shelves';
import { Skies } from './store/Skies';
import { buildStats } from './store/stats';
import { emptyTotals } from './store/totals';
import {
  CashierState,
  CheckoutKind,
  CustomerState,
  DayPhase,
  GuardianState,
  HelpReason,
  Mobility,
  StoreEvent,
  WalkOut,
} from './types';
import type {
  Camera,
  CustomerMetrics,
  Point,
  SimConfig,
  SimEvents,
  Sky,
  StoreStats,
  Viewport,
} from './types';

/**
 * The simulation engine. Has no DOM dependency, so it runs headless in tests.
 *
 * It runs the shop floor itself (customers, checkouts, cashiers and guardians) and the trading
 * day, and hands everything else to a department: shelves, go-backs, the back of house, the order
 * desk, security, arrivals and the weather. People in the store see it through the narrow world
 * interfaces they declare.
 */
export class Store implements CustomerWorld, CheckoutWorld, CourierWorld, GuardianWorld {
  readonly events = new EventEmitter<SimEvents>();
  readonly camera: Camera = { x: 0, y: 0, zoom: 1 };

  config: SimConfig;
  map!: TileMap;
  customers: Customer[] = [];
  checkouts: Checkout[] = [];
  guardians: Guardian[] = [];
  cashiers: Cashier[] = [];
  carPark!: CarPark;
  forecourt!: Forecourt;
  gate: ReceiptGate | null = null;
  /** Metrics of everyone who has left, in order of departure. */
  departures: CustomerMetrics[] = [];

  private skies!: Skies;
  private shelves!: Shelves;
  private pile!: GoBackPile;
  private backOfHouse!: BackOfHouse;
  private orderDesk!: OrderDesk;
  private security!: Security;
  private arrivals!: Arrivals;
  private crowding!: Crowding;

  private ticks = 0;
  private pendingSeconds = 0;
  private spawned = 0;
  private temperRng!: Rng;
  private totals = emptyTotals();
  /** How far closing time has got. */
  private closing: 'open' | 'announced' | 'closed' = 'open';
  private helpRequests: HelpRequest[] = [];
  /** Drivers who had given up, and when, the last time it was mentioned. */
  private lastTurnedAway = { count: 0, clock: -Infinity };

  /** What every department shares, always up to date. */
  private readonly context = new LiveContext(
    this,
    () => this.totals,
    (text) => this.notice(text),
  );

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

  // --- The departments' people and things, for drawing and for tests ---------------------

  get conditions(): Conditions {
    return this.skies.conditions;
  }

  get weather(): Sky {
    return this.skies.at(this.clock);
  }

  get stockroom(): Stockroom {
    return this.shelves.stockroom;
  }

  /** Shopping left on the floor by people who walked out. */
  get goBacks(): GoBack[] {
    return this.pile.items;
  }

  get warehouseWorkers(): readonly WarehouseWorker[] {
    return this.backOfHouse.workers;
  }

  get lorry(): LorryVisit | null {
    return this.backOfHouse.lorry;
  }

  get spills(): readonly Spill[] {
    return this.backOfHouse.spills;
  }

  get couriers(): readonly Courier[] {
    return this.orderDesk.couriers;
  }

  /** App orders that have come in, or will by the time their courier is on the way. */
  get orders(): readonly AppOrder[] {
    return this.orderDesk.orders;
  }

  get orderStaff(): readonly OrderStaff[] {
    return this.orderDesk.staff;
  }

  get thieves(): readonly Thief[] {
    return this.security.thieves;
  }

  get securityGuards(): readonly SecurityGuard[] {
    return this.security.guards;
  }

  get police(): PoliceVisit | null {
    return this.security.police;
  }

  // --- The trading day --------------------------------------------------------------------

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
    const { seed, selfCheckoutRatio, guardians, foodToGo, receiptGate } = this.config;
    this.skies = new Skies(this.config);
    this.map = TileMap.createStore(
      Math.round(LANE_COUNT * selfCheckoutRatio),
      foodToGo,
      receiptGate,
    );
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
    this.customers = [];
    this.departures = [];
    this.helpRequests = [];
    this.lastTurnedAway = { count: 0, clock: -Infinity };
    this.totals = emptyTotals();
    this.closing = 'open';
    this.ticks = 0;
    this.pendingSeconds = 0;
    this.spawned = 0;
    this.temperRng = createRng(seed ^ 0x6b43a9b5);

    const { context } = this;
    this.crowding = new Crowding(this.map.width);
    this.security = new Security(context, {
      events: this.events,
      customers: () => this.customers,
      checkouts: () => this.checkouts,
      staffNear: (position, within) => this.staffNear(position, within),
      takeStock: (shelf, wanted) => this.shelves.takeStock(shelf, wanted),
      leaveShopping: (customer) => this.pile.leave(customer),
    });
    this.arrivals = new Arrivals(context);
    this.shelves = new Shelves(context, new Stockroom(this.map), createRng(seed ^ 0x3ad8025f));
    this.orderDesk = new OrderDesk(context, this.shelves, createRng(seed ^ 0x1d872b41));
    this.pile = new GoBackPile(context, this.stockroom);
    this.backOfHouse = new BackOfHouse(
      context,
      this.shelves,
      this.pile,
      createRng(seed ^ 0x77c1d4ab),
    );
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

  spawnCustomer(id = ++this.arrivals.planned, delay = 0): Customer {
    this.spawned++;
    const customer = new Customer({
      id,
      seed: this.config.seed,
      map: this.map,
      enteredAt: this.clock,
      conditions: this.arrivals.takeConditions(id),
      scarcity: 1 - this.shelves.toiletRollFill,
      delay,
    });
    this.customers.push(customer);
    if (customer.mobility !== Mobility.OnFoot) this.totals.mobilityCustomers++;
    this.events.emit('customerEntered', { id: customer.id, profile: customer.profile });
    const lane = this.chooseCheckout(customer);
    customer.glanceFromDoor(lane.line.estimateWait(), lane.queue.length, this);
    return customer;
  }

  getStats(): StoreStats {
    return buildStats({
      store: this.context,
      finished: this.finished,
      spawned: this.spawned,
      customers: this.customers,
      checkouts: this.checkouts,
      cashiers: this.cashiers,
      guardians: this.guardians,
      restocking: this.restockers().length,
      shelves: this.shelves,
      stockroom: this.stockroom,
      goBacks: this.pile,
      backOfHouse: this.backOfHouse,
      orderDesk: this.orderDesk,
      security: this.security,
      forecourt: this.forecourt,
      day: { timeOfDay: this.timeOfDay, phase: this.phase },
    });
  }

  // --- The camera -------------------------------------------------------------------------

  /** Sets the zoom, keeping the world point under `anchor` (a screen position) where it is. */
  zoomTo(zoom: number, anchor: Point, viewport: Viewport): void {
    camera.zoomTo(this.camera, zoom, anchor, viewport);
  }

  /** Moves the camera by a drag measured in screen pixels. */
  panBy(dx: number, dy: number): void {
    camera.panBy(this.camera, dx, dy);
  }

  /** Points the camera at a world position, never further out than the edge of the site. */
  centreOn(world: Point): void {
    camera.centreOn(this.camera, world);
  }

  // --- Customers --------------------------------------------------------------------------

  /** Picks the lane with the lowest perceived cost: waiting, service, walking and reluctance. */
  chooseCheckout(customer: Customer): Checkout {
    return lanes.chooseCheckout(customer, this.checkouts, this.conditions);
  }

  tillStaging(customer: Customer): Point | null {
    return lanes.tillStaging(customer, this.checkouts, this.conditions);
  }

  quickerLane(customer: Customer, remaining: number): Checkout | null {
    return lanes.quickerLane(customer, remaining, this.checkouts, this.conditions);
  }

  takeStock(shelf: Tile, wanted: number): number {
    return this.shelves.takeStock(shelf, wanted);
  }

  reportMissing(value: number): void {
    this.totals.missedSales += value;
  }

  speedAt(position: Point): number {
    return this.crowding.speedAt(position);
  }

  reportGaveUp(customer: Customer, checkout: Checkout): void {
    this.totals.gaveUpSelf++;
    const who = MOBILITY_NAMES[customer.mobility];
    this.notice(`${who} gave up on self-checkout ${checkout.lane + 1} and went to a till`);
  }

  walkedOut(customer: Customer, why: WalkOut): void {
    if (why === WalkOut.Balked) this.totals.balked++;
    if (why === WalkOut.Reneged) this.totals.reneged++;
    if (why === WalkOut.TurnedRound) {
      // They never picked anything up, but everything they came for is a sale lost.
      this.totals.turnedRound++;
      this.totals.walkedOutValue += customer.basket.reduce((sum, item) => sum + item.price, 0);
    }
    this.pile.leave(customer);
  }

  reportRow(customer: Customer, checkout: Checkout): void {
    this.totals.rows++;
    this.events.emit('row', { customer: customer.id, lane: checkout.lane });
    this.notice(`Angry customer at lane ${checkout.lane + 1}: “${grievance(customer)}”`);
  }

  // --- Staff ------------------------------------------------------------------------------

  /**
   * The oldest go-back that nobody is dealing with yet, and any others close to it that fit in the
   * same cage, as a job for whoever claims them.
   */
  claimGoBack(): GoBackRun | null {
    return this.pile.claim();
  }

  claimGuardianJob(): StaffJob | null {
    const busy = this.guardians.filter((guardian) => guardian.run).length;
    // Somebody stays with the machines, unless there is only one guardian to do everything.
    if (busy > 0 && busy >= this.guardians.length - 1) return null;
    return this.pile.claim() ?? (this.cashiers.length > 0 ? null : this.shelves.planRestock());
  }

  claimCourier(): Courier | null {
    return this.orderDesk.claimForGuardian(this.helpRequests[0]?.raisedAt ?? null);
  }

  orderCollected(courier: Courier): void {
    this.orderDesk.orderCollected(courier);
  }

  claimHelp(): HelpRequest | null {
    const request = this.helpRequests.shift();
    if (!request) return null;
    request.claimed = true;
    return request;
  }

  get hasSecurity(): boolean {
    return this.security.hasGuards;
  }

  callPoliceTo(request: HelpRequest): boolean {
    return this.security.callPoliceTo(request);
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

  // --- Each tick --------------------------------------------------------------------------

  private tick(): void {
    this.ticks++;
    this.changeWeather();
    this.planArrivals();
    this.carPark.waitOutside = this.timeOfDay < this.config.opensAt * 3600;
    this.announceClosing();
    for (const { id, delay } of this.carPark.takeArrivals()) {
      const courier = this.orderDesk.arrived(id);
      if (courier) this.orderDesk.admit(courier);
      else if (this.isClosed) this.arrivals.lockOut(id);
      else this.spawnCustomer(id, delay);
    }
    for (const id of this.carPark.takeLost()) {
      this.orderDesk.forget(id);
      this.arrivals.forget(id);
    }
    this.reportTurnedAway();
    this.security.admitThieves(this.isOpen);
    if (this.ticks % Math.round(1 / STEP_SECONDS) === 0) {
      this.manageCashiers();
      this.shelves.reportSoldOut();
      this.countStaffTime();
    }
    this.crowding.survey({
      customers: this.customers,
      checkouts: this.checkouts,
      cages: this.restockers()
        .filter((worker) => worker.run?.inTheWay)
        .map(({ position }) => position),
      incidents: this.security.incidents(),
      spills: this.backOfHouse.spills,
      goBacks: this.pile.items.map(({ position }) => position),
      wetFloor: this.skies.floorIsWet(this.clock),
    });
    for (const customer of this.customers) customer.update(STEP_SECONDS, this);
    for (const checkout of this.checkouts) checkout.update(STEP_SECONDS, this);
    for (const guardian of this.guardians) guardian.update(STEP_SECONDS, this);
    this.pile.clearCollected();
    this.backOfHouse.update(STEP_SECONDS);
    this.orderDesk.update(STEP_SECONDS, this);
    this.gate?.update(STEP_SECONDS);
    for (const cashier of this.cashiers) cashier.update(STEP_SECONDS, this.map);
    this.security.update(STEP_SECONDS);
    this.recordDepartures();
    this.orderDesk.record();
    this.forecourt.update(STEP_SECONDS, this.clock);
    this.carPark.update(STEP_SECONDS, this.clock);
    if (this.finished) this.events.emit('finished', this.getStats());
  }

  private changeWeather(): void {
    const news = this.skies.update(this.clock);
    if (!news) return;
    this.carPark.conditions = this.conditions;
    this.notice(news);
  }

  /** Lets people outside know when they are due, early enough to drive here. */
  private planArrivals(): void {
    const horizon = this.clock + OUTSIDE.notice;
    this.arrivals.plan(horizon);
    this.orderDesk.plan(horizon);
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
    const quietest = (): Cashier =>
      onTill
        .filter((each) => each !== due)
        .reduce((best, each) =>
          each.checkout.queue.length < best.checkout.queue.length ? each : best,
        );
    // One spare till is kept back, so that go-backs never hold up anybody's break.
    const goBack = spare > 1 && this.pile.waitingForCashier() ? this.pile.claim() : null;
    if (goBack) {
      quietest().startRestocking(goBack);
      spare--;
    }
    const queuing = onTill.reduce((sum, each) => sum + each.checkout.queue.length, 0);
    const urgent = Math.min(...this.shelves.departmentFill().values()) < STOCK.urgentBelow;
    const busy = queuing > onTill.length * STAFF.longQueue;
    if (spare <= 0 || (busy && !urgent)) return;
    const low = this.shelves.lowShelves().length;
    const restocking = this.cashiers.filter((each) => each.run).length;
    if (restocking >= Math.ceil(low / STOCK.lowShelvesPerPerson)) return;
    const run = this.shelves.planRestock();
    if (run) quietest().startRestocking(run);
  }

  /** Staff time away from tills and machines, which is paid at the shop-floor rate. */
  private countStaffTime(): void {
    for (const worker of this.restockers()) {
      if (worker instanceof Guardian) this.totals.guardianRestocking++;
      else this.totals.cashierRestocking++;
      if (worker.run instanceof GoBackRun) this.totals.goBackSeconds++;
    }
    for (const worker of this.backOfHouse.workers) {
      if (worker.job instanceof GoBackRun) this.totals.goBackSeconds++;
    }
  }

  private restockers(): (Cashier | Guardian)[] {
    return [...this.cashiers, ...this.guardians].filter(
      (each) => each.run && (each instanceof Guardian || each.state === CashierState.Restocking),
    );
  }

  /** Whether staff filling shelves or clearing up are close enough to see what goes on here. */
  private staffNear(position: Point, within: number): boolean {
    const isNear = (other: Point): boolean =>
      Math.hypot(other.x - position.x, other.y - position.y) < within;
    return (
      this.restockers().some((worker) => isNear(worker.position)) ||
      this.backOfHouse.workers.some((worker) => worker.job && isNear(worker.position))
    );
  }

  /** Every few minutes at most, or it would drown out everything else. */
  private reportTurnedAway(): void {
    const { count, clock } = this.lastTurnedAway;
    const more = this.carPark.turnedAway - count;
    if (more === 0 || this.clock - clock < 180) return;
    this.lastTurnedAway = { count: this.carPark.turnedAway, clock: this.clock };
    this.notice(`${more} gave up queuing for the car park`);
  }

  private recordDepartures(): void {
    const gone = this.customers.filter((customer) => customer.state === CustomerState.Gone);
    if (gone.length === 0) return;
    this.customers = this.customers.filter((customer) => customer.state !== CustomerState.Gone);
    for (const customer of gone) {
      const metrics = customer.metrics(this.clock);
      this.departures.push(metrics);
      this.carPark.left(customer, recordDeparture(this.totals, customer, metrics));
      this.events.emit('customerLeft', metrics);
    }
  }

  private notice(text: string): void {
    this.events.emit('notice', { text, clock: this.clock });
  }
}
