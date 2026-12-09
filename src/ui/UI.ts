import {
  DEFAULT_SPEED,
  ISO_HALF_HEIGHT,
  ISO_HALF_WIDTH,
  LANE_COUNT,
  MAX_SPEED,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../data';
import type { Checkout } from '../sim/Checkout';
import type { Store } from '../sim/Store';
import { grievance, moodWord, thoughtFor } from '../sim/thoughts';
import { conditionsFor } from '../sim/conditions';
import { clockFace, runStart, tradingSeconds } from '../sim/day';
import {
  CashierState,
  GuardianState,
  CheckoutKind,
  CustomerProfile,
  Season,
  StoreEvent,
  Weather,
} from '../sim/types';
import type { LaneStats, Point, SimConfig, Viewport } from '../sim/types';
import { clamp, project, screenToWorld } from '../utils';
import { MiniMap } from './MiniMap';
import { PERSON_HEIGHT } from './peopleArt';
import { LANE_NAMES, PROFILE_COLOURS, Renderer, STAFF_COLOURS, customerSpot } from './Renderer';
import { Sound } from './Sound';

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing #${id} in index.html`);
  return found;
}

const pounds = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  maximumFractionDigits: 0,
});
const poundsAndPence = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });

function duration(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}m ${String(whole % 60).padStart(2, '0')}s`;
}

/** Writes only when the text changed, so per-frame updates do not trigger needless layout. */
function moodText(mood: number | null): string {
  return mood === null ? '–' : `${Math.round(mood)} (${moodWord(mood).toLowerCase()})`;
}

function setText(target: Element, text: string): void {
  if (target.textContent !== text) target.textContent = text;
}

function laneState({ help, staffed, accepting, current }: Checkout): string {
  if (help) return `Locked: ${help.reason}`;
  if (!staffed) return 'Closed';
  if (!accepting) return 'Closing';
  return current ? 'Serving' : 'Free';
}

/** Wires the page to the store: controls, live stats, zoom, pan, tooltip and drawing. */
export class UI {
  /** Simulated seconds per real second. */
  speed = DEFAULT_SPEED;
  paused = false;

  private readonly canvas = element('map', HTMLCanvasElement);
  private readonly tooltip = element('tooltip', HTMLDivElement);
  private readonly sky = element('sky', HTMLParagraphElement);
  private shownWeather: Weather | null = null;
  private readonly runState = element('run-state', HTMLSpanElement);
  private readonly clock = element('clock', HTMLOutputElement);
  private readonly progress = element('progress', HTMLProgressElement);
  private readonly pending = element('pending', HTMLParagraphElement);
  private readonly inputs = {
    customersPerMinute: element('customers-per-minute', HTMLInputElement),
    selfCheckoutRatio: element('self-ratio', HTMLInputElement),
    guardians: element('guardians', HTMLInputElement),
    shelfFillers: element('shelf-fillers', HTMLInputElement),
    orderStaff: element('order-staff', HTMLInputElement),
    opensAt: element('opens-at', HTMLInputElement),
    closesAt: element('closes-at', HTMLInputElement),
    securityGuards: element('security', HTMLInputElement),
    foodToGo: element('food-to-go', HTMLInputElement),
    receiptGate: element('receipt-gate', HTMLInputElement),
    purchaseLimit: element('purchase-limit', HTMLInputElement),
    fuelLimit: element('fuel-limit', HTMLInputElement),
    changeableWeather: element('changeable-weather', HTMLInputElement),
    deliveriesPerHour: element('deliveries', HTMLInputElement),
    lorriesPerHour: element('lorries', HTMLInputElement),
    speed: element('speed', HTMLInputElement),
    zoom: element('zoom', HTMLInputElement),
  };
  private readonly choices = {
    weather: element('weather', HTMLSelectElement),
    season: element('season', HTMLSelectElement),
    event: element('event', HTMLSelectElement),
  };
  private readonly stats = {
    profit: element('stat-profit', HTMLElement),
    revenue: element('stat-revenue', HTMLElement),
    labour: element('stat-labour', HTMLElement),
    equipment: element('stat-equipment', HTMLElement),
    shrinkage: element('stat-shrinkage', HTMLElement),
    customers: element('stat-customers', HTMLElement),
    inStore: element('stat-in-store', HTMLElement),
    queuing: element('stat-queuing', HTMLElement),
    abandoned: element('stat-abandoned', HTMLElement),
    time: element('stat-time', HTMLElement),
    queue: element('stat-queue', HTMLElement),
    interventions: element('stat-interventions', HTMLElement),
    shelves: element('stat-shelves', HTMLElement),
    missed: element('stat-missed', HTMLElement),
    onTills: element('stat-on-tills', HTMLElement),
    restocking: element('stat-restocking', HTMLElement),
    onBreak: element('stat-on-break', HTMLElement),
    thieves: element('stat-thieves', HTMLElement),
    stolen: element('stat-stolen', HTMLElement),
    suspects: element('stat-suspects', HTMLElement),
    police: element('stat-police', HTMLElement),
    policeAtCheckout: element('stat-police-checkout', HTMLElement),
    scaredOff: element('stat-scared', HTMLElement),
    cutShort: element('stat-cut-short', HTMLElement),
    lostToAlarm: element('stat-alarm-lost', HTMLElement),
    wageTills: element('stat-wage-tills', HTMLElement),
    wageFloor: element('stat-wage-floor', HTMLElement),
    wageGuardians: element('stat-wage-guardians', HTMLElement),
    wageSecurity: element('stat-wage-security', HTMLElement),
    wageWarehouse: element('stat-wage-warehouse', HTMLElement),
    wageOrders: element('stat-wage-orders', HTMLElement),
    wageForecourt: element('stat-wage-forecourt', HTMLElement),
    fuelTank: element('stat-fuel-tank', HTMLElement),
    fuelQueue: element('stat-fuel-queue', HTMLElement),
    fuelServed: element('stat-fuel-served', HTMLElement),
    fuelAway: element('stat-fuel-away', HTMLElement),
    fuelSold: element('stat-fuel-sold', HTMLElement),
    fuelProfit: element('stat-fuel-profit', HTMLElement),
    parkingDelay: element('stat-parking-delay', HTMLElement),
    parkingQueue: element('stat-parking-queue', HTMLElement),
    turnedAway: element('stat-turned-away', HTMLElement),
    tookBus: element('stat-took-bus', HTMLElement),
    tookTaxi: element('stat-took-taxi', HTMLElement),
    toiletRoll: element('stat-toilet-roll', HTMLElement),
    stockroom: element('stat-stockroom', HTMLElement),
    freezer: element('stat-freezer', HTMLElement),
    spills: element('stat-spills', HTMLElement),
    lorries: element('stat-lorries', HTMLElement),
    orders: element('stat-orders', HTMLElement),
    ordersInProgress: element('stat-orders-in-progress', HTMLElement),
    ordersReady: element('stat-orders-ready', HTMLElement),
    ordersReadyTime: element('stat-orders-ready-time', HTMLElement),
    ordersMissing: element('stat-orders-missing', HTMLElement),
    courierWait: element('stat-courier-wait', HTMLElement),
    commission: element('stat-commission', HTMLElement),
    rows: element('stat-rows', HTMLElement),
    moodNow: element('stat-mood-now', HTMLElement),
    moodLeaving: element('stat-mood-leaving', HTMLElement),
    wontReturn: element('stat-wont-return', HTMLElement),
    turnedRound: element('stat-turned-round', HTMLElement),
    balked: element('stat-balked', HTMLElement),
    reneged: element('stat-reneged', HTMLElement),
    switched: element('stat-switched', HTMLElement),
    goBacks: element('stat-go-backs', HTMLElement),
    onFloor: element('stat-on-floor', HTMLElement),
    goBackItems: element('stat-go-back-items', HTMLElement),
    binned: element('stat-binned', HTMLElement),
    clearingUp: element('stat-clearing-up', HTMLElement),
    walkedOutValue: element('stat-walked-out-value', HTMLElement),
    futureSpend: element('stat-future-spend', HTMLElement),
    accessCustomers: element('stat-access-customers', HTMLElement),
    accessGaveUp: element('stat-access-gave-up', HTMLElement),
    accessHelped: element('stat-access-helped', HTMLElement),
    stormedOut: element('stat-stormed-out', HTMLElement),
    staffUpset: element('stat-staff-upset', HTMLElement),
  };
  private readonly laneRows = {
    [CheckoutKind.Self]: element('lanes-self', HTMLTableRowElement),
    [CheckoutKind.Manned]: element('lanes-manned', HTMLTableRowElement),
  };

  private readonly renderer: Renderer;
  private readonly miniMap: MiniMap;
  private readonly sound = new Sound();
  /** Seconds of animation shown so far. Stops while paused. */
  private time = 0;
  private readonly feed = element('feed', HTMLOListElement);
  private viewport: Viewport = { width: 1, height: 1 };
  private pointer: Point | null = null;

  constructor(private readonly store: Store) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.renderer = new Renderer(ctx);
    this.miniMap = new MiniMap(element('minimap', HTMLCanvasElement), (world) =>
      store.centreOn(world),
    );

    this.resize();
    this.fitStore();
    new ResizeObserver(() => this.resize()).observe(this.canvas);

    store.events.on('notice', ({ text, clock }) => this.addNotice(text, clock));

    this.bindControls();
    this.bindCamera();
    this.buildLegend();
    for (const name of ['scan', 'error', 'guardianArrival', 'alarm'] as const) {
      store.events.on(name, () => this.sound.play(name));
    }
  }

  private addNotice(text: string, clock: number): void {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = clockFace(runStart(this.store.config) + clock);
    row.append(time, text);
    this.feed.prepend(row);
    while (this.feed.children.length > 4) this.feed.lastElementChild?.remove();
  }

  /** Called every animation frame. */
  render(elapsed: number): void {
    if (!this.paused) this.time += elapsed;
    this.renderer.draw(this.store, this.viewport, window.devicePixelRatio, this.time, this.speed);
    this.miniMap.draw(this.store, this.viewport);
    this.renderStats();
    this.renderTooltip();
  }

  private bindControls(): void {
    const { config } = this.store;
    const { inputs } = this;
    inputs.customersPerMinute.value = String(config.customersPerMinute);
    inputs.selfCheckoutRatio.value = String(config.selfCheckoutRatio);
    inputs.guardians.value = String(config.guardians);
    inputs.shelfFillers.value = String(config.shelfFillers);
    inputs.orderStaff.value = String(config.orderStaff);
    inputs.opensAt.value = String(config.opensAt);
    inputs.closesAt.value = String(config.closesAt);
    inputs.securityGuards.value = String(config.securityGuards);
    inputs.foodToGo.checked = config.foodToGo;
    inputs.receiptGate.checked = config.receiptGate;
    inputs.purchaseLimit.checked = config.purchaseLimit;
    inputs.fuelLimit.checked = config.fuelLimit;
    inputs.changeableWeather.checked = config.changeableWeather;
    inputs.deliveriesPerHour.value = String(config.deliveriesPerHour);
    inputs.lorriesPerHour.value = String(config.lorriesPerHour);
    this.choices.weather.append(...Object.values(Weather).map((each) => new Option(each)));
    this.choices.season.append(...Object.values(Season).map((each) => new Option(each)));
    this.choices.event.append(...Object.values(StoreEvent).map((each) => new Option(each)));
    this.choices.event.value = config.event;
    this.choices.weather.value = config.weather;
    this.choices.season.value = config.season;
    inputs.speed.max = String(MAX_SPEED);
    inputs.speed.value = String(this.speed);
    this.syncZoom();

    const form = element('controls', HTMLFormElement);
    form.addEventListener('input', () => this.showSettings());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.feed.replaceChildren();
      this.store.reset(this.readConfig());
      this.setPaused(false);
      this.showSettings();
    });
    inputs.speed.addEventListener('input', () => {
      this.speed = inputs.speed.valueAsNumber;
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      button.addEventListener('click', () => {
        this.speed = Number(button.dataset.speed);
        inputs.speed.max = String(MAX_SPEED);
        inputs.speed.value = String(this.speed);
        this.showSettings();
      });
    }
    inputs.zoom.addEventListener('input', () => {
      const { width, height } = this.viewport;
      this.store.zoomTo(inputs.zoom.valueAsNumber, { x: width / 2, y: height / 2 }, this.viewport);
    });
    element('pause', HTMLButtonElement).addEventListener('click', () =>
      this.setPaused(!this.paused),
    );
    const mute = element('mute', HTMLButtonElement);
    mute.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      mute.textContent = this.sound.muted ? 'Sound off' : 'Sound on';
      mute.setAttribute('aria-pressed', String(!this.sound.muted));
    });
    this.showSettings();
  }

  private bindCamera(): void {
    const { canvas, store } = this;
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        // Some browsers report lines rather than pixels.
        const pixels =
          event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
        const anchor = { x: event.offsetX, y: event.offsetY };
        store.zoomTo(store.camera.zoom * Math.exp(-pixels * 0.0015), anchor, this.viewport);
        this.syncZoom();
      },
      { passive: false },
    );
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
      this.pointer = { x: event.offsetX, y: event.offsetY };
    });
    canvas.addEventListener('pointermove', (event) => {
      const next = { x: event.offsetX, y: event.offsetY };
      if (this.pointer && canvas.hasPointerCapture(event.pointerId)) {
        store.panBy(next.x - this.pointer.x, next.y - this.pointer.y);
      }
      this.pointer = next;
    });
    const release = (): void => canvas.classList.remove('dragging');
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
    });
  }

  private buildLegend(): void {
    const entries = [
      ...Object.values(CustomerProfile).map((name) => [name, PROFILE_COLOURS[name]] as const),
      ['Guardian', STAFF_COLOURS.guardian] as const,
      ['Cashier', STAFF_COLOURS.cashier] as const,
      ['Security', STAFF_COLOURS.security] as const,
      ['Police', STAFF_COLOURS.police] as const,
      ['Warehouse', STAFF_COLOURS.warehouse] as const,
      ['Online orders', STAFF_COLOURS.orders] as const,
      ['Courier', STAFF_COLOURS.courier] as const,
      ['Thief', STAFF_COLOURS.thief] as const,
    ];
    const legend = element('legend', HTMLUListElement);
    for (const [name, colour] of entries) {
      const swatch = document.createElement('i');
      swatch.style.background = colour;
      const row = document.createElement('li');
      row.append(swatch, name);
      legend.append(row);
    }
  }

  private readConfig(): Omit<SimConfig, 'seed'> {
    return {
      customersPerMinute: this.inputs.customersPerMinute.valueAsNumber,
      selfCheckoutRatio: this.inputs.selfCheckoutRatio.valueAsNumber,
      guardians: this.inputs.guardians.valueAsNumber,
      shelfFillers: this.inputs.shelfFillers.valueAsNumber,
      orderStaff: this.inputs.orderStaff.valueAsNumber,
      securityGuards: this.inputs.securityGuards.valueAsNumber,
      foodToGo: this.inputs.foodToGo.checked,
      receiptGate: this.inputs.receiptGate.checked,
      purchaseLimit: this.inputs.purchaseLimit.checked,
      fuelLimit: this.inputs.fuelLimit.checked,
      deliveriesPerHour: this.inputs.deliveriesPerHour.valueAsNumber,
      lorriesPerHour: this.inputs.lorriesPerHour.valueAsNumber,
      weather: this.choices.weather.value as Weather,
      changeableWeather: this.inputs.changeableWeather.checked,
      season: this.choices.season.value as Season,
      event: this.choices.event.value as StoreEvent,
      opensAt: this.inputs.opensAt.valueAsNumber,
      closesAt: this.inputs.closesAt.valueAsNumber,
    };
  }

  /** Refreshes the numbers beside the sliders, and says when a reset is needed to apply them. */
  private showSettings(): void {
    const next = this.readConfig();
    const selfLanes = Math.round(next.selfCheckoutRatio * LANE_COUNT);
    const show = (input: HTMLInputElement, text: string): void => {
      setText(element(`${input.id}-value`, HTMLOutputElement), text);
    };
    const { config } = this.store;
    const isCurrent = (['weather', 'season', 'event', 'changeableWeather'] as const).every(
      (key) => next[key] === config[key],
    );
    const weather = isCurrent ? this.store.weather.now : next.weather;
    const actual = next.customersPerMinute * conditionsFor({ ...next, weather }).arrivals;
    const usual = String(next.customersPerMinute);
    const isUsual = actual === next.customersPerMinute;
    show(this.inputs.customersPerMinute, isUsual ? usual : `${usual}, now ${actual.toFixed(1)}`);
    show(this.inputs.deliveriesPerHour, String(next.deliveriesPerHour));
    show(this.inputs.lorriesPerHour, String(next.lorriesPerHour));
    show(this.inputs.selfCheckoutRatio, `${selfLanes} of ${LANE_COUNT} lanes`);
    show(this.inputs.guardians, String(next.guardians));
    show(this.inputs.shelfFillers, String(next.shelfFillers));
    show(
      this.inputs.orderStaff,
      next.orderStaff === 0 ? 'None: guardians hand over' : String(next.orderStaff),
    );
    show(this.inputs.securityGuards, String(next.securityGuards));
    show(this.inputs.opensAt, clockFace(next.opensAt * 3600));
    show(this.inputs.closesAt, clockFace(next.closesAt * 3600));
    show(this.inputs.speed, this.speed === 1 ? 'Real time' : `${this.speed}×`);
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === this.speed));
    }
    show(this.inputs.zoom, `${Number(this.inputs.zoom.value).toFixed(2)}×`);

    const changed = (Object.keys(next) as (keyof typeof next)[]).some(
      (key) => next[key] !== config[key],
    );
    setText(this.pending, changed ? 'Press Reset to apply these changes.' : '');
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    element('pause', HTMLButtonElement).textContent = paused ? 'Resume' : 'Pause';
  }

  private syncZoom(): void {
    this.inputs.zoom.value = String(this.store.camera.zoom);
    setText(element('zoom-value', HTMLOutputElement), `${this.store.camera.zoom.toFixed(2)}×`);
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    this.viewport = { width: clientWidth, height: clientHeight };
    this.canvas.width = Math.round(clientWidth * window.devicePixelRatio);
    this.canvas.height = Math.round(clientHeight * window.devicePixelRatio);
  }

  /** Starts with the whole store in view, if the window is big enough for that. */
  private fitStore(): void {
    const { map, camera } = this.store;
    const { width, height } = this.viewport;
    const span = map.width + map.height;
    const fit = Math.min(
      width / ((span + 2) * ISO_HALF_WIDTH),
      // Leave headroom for the back walls.
      height / ((span + 12) * ISO_HALF_HEIGHT),
    );
    camera.zoom = clamp(fit, MIN_ZOOM, MAX_ZOOM);
    // Centre the diamond itself, whose middle is not the middle of the floor.
    this.store.centreOn({
      x: ((map.width - map.height) / 2) * ISO_HALF_WIDTH,
      y: (span / 2 - 2) * ISO_HALF_HEIGHT,
    });
  }

  private renderStats(): void {
    const stats = this.store.getStats();
    setText(this.clock, clockFace(stats.day.timeOfDay));
    const state = stats.finished ? 'Closed for the day' : stats.day.phase;
    setText(this.runState, this.paused && !stats.finished ? 'Paused' : state);
    const { now, next } = this.store.weather;
    const change =
      next && `, ${next.weather.toLowerCase()} in ${Math.ceil(next.inSeconds / 60)} min`;
    setText(this.sky, `${now}${change ?? ''}`);
    if (this.shownWeather !== now) {
      this.shownWeather = now;
      this.showSettings();
    }
    this.progress.value = stats.clockSeconds / tradingSeconds(this.store.config);

    setText(this.stats.profit, pounds.format(stats.netProfit));
    this.stats.profit.classList.toggle('negative', stats.netProfit < 0);
    setText(this.stats.revenue, pounds.format(stats.totalRevenue));
    setText(this.stats.labour, pounds.format(stats.totalLaborCost));
    setText(this.stats.equipment, pounds.format(stats.totalEquipmentCost));
    setText(this.stats.shrinkage, poundsAndPence.format(stats.totalShrinkage));
    setText(this.stats.customers, String(stats.totalCustomers));
    setText(this.stats.inStore, String(stats.customersInStore));
    setText(this.stats.queuing, String(stats.customersQueuing));
    setText(this.stats.abandoned, String(stats.customersAbandoned));
    setText(this.stats.time, duration(stats.avgTimeInStore));
    setText(this.stats.queue, duration(stats.avgQueueSeconds));
    setText(this.stats.interventions, String(stats.interventions));
    setText(this.stats.shelves, `${Math.round(stats.shelfFill * 100)}%`);
    setText(this.stats.missed, pounds.format(stats.missedSales));
    setText(this.stats.onTills, String(stats.staff.onTills));
    setText(this.stats.restocking, String(stats.staff.restocking));
    setText(this.stats.onBreak, String(stats.staff.onBreak));
    const { thieves, caught, stolen, suspects, wronglySuspected, policeVisits } = stats.security;
    setText(this.stats.thieves, `${caught} of ${thieves}`);
    setText(this.stats.stolen, pounds.format(stolen));
    setText(this.stats.suspects, `${suspects} (${wronglySuspected} innocent)`);
    setText(this.stats.police, String(policeVisits));
    const { policeAtCheckout, scaredOff, cutShort, lostToAlarm } = stats.security;
    setText(this.stats.policeAtCheckout, String(policeAtCheckout));
    setText(this.stats.scaredOff, String(scaredOff));
    setText(this.stats.cutShort, String(cutShort));
    setText(this.stats.lostToAlarm, pounds.format(lostToAlarm));
    const { wages, traffic } = stats;
    setText(this.stats.wageTills, pounds.format(wages.tills));
    setText(this.stats.wageFloor, pounds.format(wages.shopFloor));
    setText(this.stats.wageGuardians, pounds.format(wages.guardians));
    setText(this.stats.wageSecurity, pounds.format(wages.security));
    setText(this.stats.wageWarehouse, pounds.format(wages.warehouse));
    setText(this.stats.wageOrders, pounds.format(wages.orders));
    setText(this.stats.wageForecourt, pounds.format(wages.forecourt));
    const { fuel } = stats;
    let tank = `${Math.round(fuel.tankFill * 100)}%`;
    if (fuel.dry) tank = 'Dry';
    if (fuel.tankerDue) tank += ', tanker due';
    setText(this.stats.fuelTank, tank);
    setText(this.stats.fuelQueue, String(fuel.queue));
    setText(this.stats.fuelServed, String(fuel.served));
    setText(this.stats.fuelAway, String(fuel.turnedAway));
    const litres = new Intl.NumberFormat('en-GB').format(Math.round(fuel.litres));
    setText(this.stats.fuelSold, `${litres} l, ${pounds.format(fuel.sales)}`);
    setText(this.stats.fuelProfit, pounds.format(fuel.profit));
    setText(this.stats.parkingDelay, duration(traffic.avgDelaySeconds));
    setText(this.stats.parkingQueue, String(traffic.waiting));
    setText(this.stats.turnedAway, String(traffic.turnedAway));
    setText(this.stats.tookBus, String(traffic.tookBus));
    setText(this.stats.tookTaxi, String(traffic.tookTaxi));
    setText(this.stats.toiletRoll, `${Math.round(stats.toiletRollFill * 100)}%`);
    setText(this.stats.stockroom, `${Math.round(stats.stockroomFill * 100)}%`);
    setText(this.stats.freezer, `${Math.round(stats.freezerFill * 100)}%`);
    setText(this.stats.spills, `${stats.spillsMopped} of ${stats.spills}`);
    setText(this.stats.lorries, String(stats.lorriesUnloaded));
    const { deliveries, tempers } = stats;
    setText(this.stats.orders, `${deliveries.collected} of ${deliveries.couriers}`);
    setText(this.stats.ordersInProgress, String(deliveries.inProgress));
    setText(this.stats.ordersReady, String(deliveries.ready));
    setText(this.stats.ordersReadyTime, duration(deliveries.avgReadySeconds));
    setText(this.stats.ordersMissing, String(deliveries.itemsMissing));
    setText(this.stats.courierWait, duration(deliveries.avgWaitSeconds));
    setText(this.stats.commission, pounds.format(stats.totalCommission));
    setText(this.stats.rows, String(tempers.rows));
    const { mood, access } = stats;
    setText(this.stats.moodNow, moodText(mood.inStore));
    setText(this.stats.moodLeaving, moodText(mood.leaving));
    const left = stats.customersServed + stats.customersAbandoned;
    const share = left === 0 ? '' : ` (${Math.round((100 * mood.wontReturn) / left)}%)`;
    setText(this.stats.wontReturn, `${mood.wontReturn}${share}`);
    const { walkOuts: out } = stats;
    setText(this.stats.turnedRound, String(out.turnedRound));
    setText(this.stats.balked, String(out.balked));
    setText(this.stats.reneged, String(out.reneged));
    setText(this.stats.switched, String(out.switched));
    setText(this.stats.goBacks, String(out.goBacks));
    setText(this.stats.onFloor, String(out.onFloor));
    setText(this.stats.goBackItems, `${out.itemsReturned} / ${out.itemsBinned}`);
    setText(this.stats.binned, poundsAndPence.format(out.binnedCost));
    setText(this.stats.clearingUp, `${Math.round(out.staffSeconds / 60)} min`);
    setText(this.stats.walkedOutValue, pounds.format(out.value));
    setText(this.stats.futureSpend, pounds.format(out.futureSpendLost));
    setText(this.stats.accessCustomers, String(access.customers));
    setText(this.stats.accessGaveUp, String(access.gaveUp));
    setText(this.stats.accessHelped, String(access.helped));
    setText(this.stats.stormedOut, String(tempers.stormedOut));
    setText(this.stats.staffUpset, String(tempers.staffUpset));
    this.renderLaneRow(CheckoutKind.Self, stats.lanes[CheckoutKind.Self]);
    this.renderLaneRow(CheckoutKind.Manned, stats.lanes[CheckoutKind.Manned]);
  }

  private renderLaneRow(kind: CheckoutKind, lane: LaneStats): void {
    const cells = this.laneRows[kind].querySelectorAll('td');
    const values = [
      String(lane.lanes),
      String(lane.served),
      duration(lane.avgQueueSeconds),
      `${Math.round(lane.utilisation * 100)}%`,
    ];
    values.forEach((value, index) => setText(cells[index], value));
  }

  private renderTooltip(): void {
    const text = this.pointer ? this.describe(this.pointer) : null;
    this.tooltip.hidden = text === null;
    if (!this.pointer || text === null) return;
    setText(this.tooltip, text);
    const { offsetWidth, offsetHeight } = this.tooltip;
    const x = clamp(this.pointer.x + 16, 0, this.viewport.width - offsetWidth - 8);
    const y = clamp(this.pointer.y + 16, 0, this.viewport.height - offsetHeight - 8);
    this.tooltip.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** Text for whatever is under the pointer: a person first, then a checkout. */
  private describe(screen: Point): string | null {
    const world = screenToWorld(screen, this.store.camera, this.viewport);
    /** Whether the pointer is on somebody standing at this spot. People are tall and thin. */
    const onPerson = (spot: Point): boolean => {
      const middle = project(spot.x, spot.y, PERSON_HEIGHT / 2);
      return Math.abs(middle.x - world.x) < 10 && Math.abs(middle.y - world.y) < 21;
    };

    // Of several people under the pointer, the nearest to the viewer is the one on top.
    const customer = this.store.customers
      .filter((each) => onPerson(customerSpot(each)))
      .sort((a, b) => b.position.x + b.position.y - a.position.x - a.position.y)[0];
    if (customer) {
      const help = customer.checkout?.current === customer ? customer.checkout.help : null;
      const value = customer.basket.reduce((sum, item) => sum + item.price, 0);
      return [
        `${customer.profile} customer #${customer.id}`,
        customer.rowing > 0 ? `Arguing: “${grievance(customer)}”` : customer.state,
        help ? `“${thoughtFor(help.reason, this.store.clock - help.raisedAt).text}”` : '',
        `${customer.basket.length} items, ${poundsAndPence.format(value)}`,
        `Walks at ${customer.speed.toFixed(1)} m/s`,
        customer.hasAgeRestrictedItems ? 'Needs an age check' : '',
        `In store for ${duration(this.store.clock - customer.enteredAt)}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    const isHere = ({ position }: { position: Point }): boolean =>
      onPerson({ x: position.x + 0.5, y: position.y + 0.5 });
    const cashier = this.store.cashiers.find(isHere);
    if (cashier) {
      const { checkout, state } = cashier;
      const idle = state === CashierState.OnTill && !checkout.current;
      return `Cashier, lane ${checkout.lane + 1}\n${idle ? 'Cleaning the till' : state}`;
    }
    const guard = this.store.securityGuards.find(isHere);
    if (guard) return `Security guard ${guard.id + 1}\n${guard.state}`;
    const { police } = this.store;
    if (police?.officers.some(isHere)) return `Police officer\n${police.state}`;
    const courier = this.store.couriers.find(isHere);
    if (courier) {
      const value = poundsAndPence.format(courier.orderValue);
      return `Courier (${courier.vehicle.toLowerCase()})\n${courier.state}\n${courier.order.length} items, ${value}`;
    }
    const worker = this.store.warehouseWorkers.find(isHere);
    if (worker) {
      const role = worker.onShopFloor ? 'Shelf filler' : 'Warehouse worker';
      return `${role} ${worker.id + 1}\n${worker.state}`;
    }
    const member = this.store.orderStaff.find(isHere);
    if (member) {
      const role = member.onDesk ? 'Collection desk' : `Order picker ${member.id}`;
      const order = member.order ?? member.courier?.ticket;
      const detail = order
        ? `\nOrder ${-order.id}: ${member.load} of ${order.items.length} items`
        : '';
      return `${role}\n${member.state}${detail}`;
    }
    const thief = this.store.thieves.find(isHere);
    if (thief) {
      return `${thief.kind}\n${thief.state}\n${thief.items} items, ${pounds.format(thief.haul)} at cost`;
    }
    const guardian = this.store.guardians.find(({ position }) =>
      onPerson({ x: position.x + 0.5, y: position.y + 0.5 }),
    );
    if (guardian) {
      const { job, state } = guardian;
      const doing = state === GuardianState.Patrolling ? job : state;
      return `Guardian ${guardian.id + 1}\n${doing}\n${guardian.interventions} call-outs`;
    }

    const checkout = this.store.checkouts.find(({ spot }) => {
      const middle = project(spot.machine.x + 0.5, spot.machine.y + 0.5, 16);
      return Math.hypot(middle.x - world.x, middle.y - world.y) < 20;
    });
    if (!checkout) return null;
    return [
      `${LANE_NAMES[checkout.kind]}, lane ${checkout.lane + 1}`,
      laneState(checkout),
      `${checkout.queue.length} in queue`,
    ].join('\n');
  }
}
