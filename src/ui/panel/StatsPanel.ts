import type { Store } from '../../sim/Store';
import { clockFace, runStart, tradingSeconds } from '../../sim/day';
import { CheckoutKind } from '../../sim/types';
import type { IncidentStats, LaneStats, Weather } from '../../sim/types';
import { duration, element, moodText, pounds, poundsAndPence, setText } from './format';

/** The live figures in the side panel. */
export class StatsPanel {
  private readonly sky = element('sky', HTMLParagraphElement);
  private shownWeather: Weather | null = null;
  private readonly runState = element('run-state', HTMLSpanElement);
  private readonly clock = element('clock', HTMLOutputElement);
  private readonly progress = element('progress', HTMLProgressElement);
  private readonly stats = {
    profit: element('stat-profit', HTMLElement),
    revenue: element('stat-revenue', HTMLElement),
    goodsCost: element('stat-goods-cost', HTMLElement),
    labour: element('stat-labour', HTMLElement),
    overheads: element('stat-overheads', HTMLElement),
    equipment: element('stat-equipment', HTMLElement),
    shrinkage: element('stat-shrinkage', HTMLElement),
    promos: element('stat-promos', HTMLElement),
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
    illCustomers: element('stat-ill-customers', HTMLElement),
    illStaff: element('stat-ill-staff', HTMLElement),
    ambulances: element('stat-ambulances', HTMLElement),
    ambulanceResponse: element('stat-ambulance-response', HTMLElement),
    firstAid: element('stat-first-aid', HTMLElement),
    wageTills: element('stat-wage-tills', HTMLElement),
    wageFloor: element('stat-wage-floor', HTMLElement),
    wageGuardians: element('stat-wage-guardians', HTMLElement),
    wageSecurity: element('stat-wage-security', HTMLElement),
    wageWarehouse: element('stat-wage-warehouse', HTMLElement),
    wageOrders: element('stat-wage-orders', HTMLElement),
    wageForecourt: element('stat-wage-forecourt', HTMLElement),
    wageMarshals: element('stat-wage-marshals', HTMLElement),
    fuelTank: element('stat-fuel-tank', HTMLElement),
    fuelQueue: element('stat-fuel-queue', HTMLElement),
    fuelServed: element('stat-fuel-served', HTMLElement),
    fuelAway: element('stat-fuel-away', HTMLElement),
    fuelClosed: element('stat-fuel-closed', HTMLElement),
    fuelSold: element('stat-fuel-sold', HTMLElement),
    fuelProfit: element('stat-fuel-profit', HTMLElement),
    carPark: element('stat-car-park', HTMLElement),
    parkingDelay: element('stat-parking-delay', HTMLElement),
    parkingTime: element('stat-parking-time', HTMLElement),
    drovePast: element('stat-drove-past', HTMLElement),
    roadQueue: element('stat-road-queue', HTMLElement),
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
    incident: element('stat-incident', HTMLElement),
    incidentTime: element('stat-incident-time', HTMLElement),
    incidentWalked: element('stat-incident-walked', HTMLElement),
    incidentAway: element('stat-incident-away', HTMLElement),
    incidentOrders: element('stat-incident-orders', HTMLElement),
    incidentLorries: element('stat-incident-lorries', HTMLElement),
    incidentSales: element('stat-incident-sales', HTMLElement),
    incidentWrittenOff: element('stat-incident-written-off', HTMLElement),
  };
  private readonly laneRows = {
    [CheckoutKind.Self]: element('lanes-self', HTMLTableRowElement),
    [CheckoutKind.Manned]: element('lanes-manned', HTMLTableRowElement),
  };

  constructor(private readonly store: Store) {}

  /** Updates every figure. `onWeatherChange` is called when the weather turns. */
  render(paused: boolean, onWeatherChange: () => void): void {
    const stats = this.store.getStats();
    setText(this.clock, clockFace(stats.day.timeOfDay));
    const state = stats.finished ? 'Closed for the day' : stats.day.phase;
    setText(this.runState, paused && !stats.finished ? 'Paused' : state);
    const { now, next } = this.store.weather;
    const change =
      next && `, ${next.weather.toLowerCase()} in ${Math.ceil(next.inSeconds / 60)} min`;
    setText(this.sky, `${now}${change ?? ''}`);
    if (this.shownWeather !== now) {
      this.shownWeather = now;
      onWeatherChange();
    }
    this.progress.value = stats.clockSeconds / tradingSeconds(this.store.config);

    setText(this.stats.profit, pounds.format(stats.netProfit));
    this.stats.profit.classList.toggle('negative', stats.netProfit < 0);
    setText(this.stats.revenue, pounds.format(stats.totalRevenue));
    setText(this.stats.goodsCost, pounds.format(stats.totalGoodsCost));
    setText(this.stats.labour, pounds.format(stats.totalLaborCost));
    setText(this.stats.overheads, pounds.format(stats.totalOverheads));
    setText(this.stats.equipment, pounds.format(stats.totalEquipmentCost));
    setText(this.stats.shrinkage, poundsAndPence.format(stats.totalShrinkage));
    const netPromo = stats.totalPromoDiscount - stats.totalPromoSupplierFunded;
    setText(this.stats.promos, `−${poundsAndPence.format(netPromo)} (${poundsAndPence.format(stats.totalPromoSupplierFunded)} from suppliers)`);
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
    const { medical } = stats;
    setText(this.stats.illCustomers, String(medical.customersIll));
    setText(this.stats.illStaff, String(medical.staffIll));
    setText(this.stats.ambulances, String(medical.ambulanceCalls));
    const response = medical.avgResponseSeconds > 0 ? duration(medical.avgResponseSeconds) : '–';
    setText(this.stats.ambulanceResponse, response);
    setText(this.stats.firstAid, duration(medical.firstAidSeconds));
    const { wages, traffic } = stats;
    setText(this.stats.wageTills, pounds.format(wages.tills));
    setText(this.stats.wageFloor, pounds.format(wages.shopFloor));
    setText(this.stats.wageGuardians, pounds.format(wages.guardians));
    setText(this.stats.wageSecurity, pounds.format(wages.security));
    setText(this.stats.wageWarehouse, pounds.format(wages.warehouse));
    setText(this.stats.wageOrders, pounds.format(wages.orders));
    setText(this.stats.wageForecourt, pounds.format(wages.forecourt));
    setText(this.stats.wageMarshals, pounds.format(wages.marshals));
    const { fuel } = stats;
    let tank = `${Math.round(fuel.tankFill * 100)}%`;
    if (fuel.dry) tank = 'Dry';
    if (fuel.tankerDue) tank += ', tanker due';
    setText(this.stats.fuelTank, tank);
    setText(this.stats.fuelQueue, String(fuel.queue));
    setText(this.stats.fuelServed, String(fuel.served));
    setText(this.stats.fuelAway, String(fuel.turnedAway));
    setText(this.stats.fuelClosed, `${fuel.closedOut}${fuel.closed ? ', coned off now' : ''}`);
    const litres = new Intl.NumberFormat('en-GB').format(Math.round(fuel.litres));
    setText(this.stats.fuelSold, `${litres} l, ${pounds.format(fuel.sales)}`);
    setText(this.stats.fuelProfit, pounds.format(fuel.profit));
    setText(this.stats.carPark, traffic.full ? 'Full: sign lit' : 'Spaces');
    setText(this.stats.parkingDelay, duration(traffic.avgDelaySeconds));
    setText(this.stats.parkingTime, duration(traffic.avgParkingSeconds));
    setText(this.stats.drovePast, String(traffic.drovePast));
    setText(this.stats.roadQueue, `${traffic.roadQueue} (${traffic.longestRoadQueue})`);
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
    this.incidentRows(stats.incidents);
    this.laneRow(CheckoutKind.Self, stats.lanes[CheckoutKind.Self]);
    this.laneRow(CheckoutKind.Manned, stats.lanes[CheckoutKind.Manned]);
  }

  private incidentRows(incidents: IncidentStats): void {
    const start = runStart(this.store.config);
    const spell = incidents.active ?? incidents.log[incidents.log.length - 1];
    let what = 'None';
    if (spell) {
      const from = clockFace(start + spell.from);
      const to = clockFace(start + spell.to);
      what = incidents.active ? `${spell.kind} to ${to}` : `${spell.kind}, ${from} to ${to}`;
      if (incidents.log.length > 1) what += ` (${incidents.log.length} so far)`;
    }
    setText(this.stats.incident, what);
    setText(this.stats.incidentTime, `${Math.round(incidents.disruptionSeconds / 60)} min`);
    setText(this.stats.incidentWalked, String(incidents.walkedOut));
    setText(this.stats.incidentAway, String(incidents.turnedAway));
    setText(this.stats.incidentOrders, String(incidents.ordersRefused));
    setText(this.stats.incidentLorries, String(incidents.lorriesCancelled));
    setText(this.stats.incidentSales, pounds.format(incidents.salesLost));
    const { itemsWrittenOff: items, writtenOffCost: cost } = incidents;
    setText(this.stats.incidentWrittenOff, `${items} items, ${pounds.format(cost)}`);
  }

  private laneRow(kind: CheckoutKind, lane: LaneStats): void {
    const cells = this.laneRows[kind].querySelectorAll('td');
    const values = [
      String(lane.lanes),
      String(lane.served),
      duration(lane.avgQueueSeconds),
      `${Math.round(lane.utilisation * 100)}%`,
    ];
    values.forEach((value, index) => setText(cells[index], value));
  }
}
