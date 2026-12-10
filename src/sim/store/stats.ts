import { ECONOMICS, FUEL, OVERHEADS } from '../../data';
import type { Cashier } from '../Cashier';
import type { Checkout } from '../Checkout';
import type { Customer } from '../Customer';
import type { Forecourt } from '../Forecourt';
import type { Guardian } from '../Guardian';
import type { Stockroom } from '../Stockroom';
import { CashierState, CheckoutKind, CustomerState } from '../types';
import type { DayStats, LaneStats, StoreStats } from '../types';
import type { BackOfHouse } from './BackOfHouse';
import type { StoreContext } from './context';
import type { GoBackPile } from './GoBackPile';
import type { Incidents } from './Incidents';
import type { OrderDesk } from './OrderDesk';
import type { Security } from './Security';
import type { Shelves } from './Shelves';
import { average } from './totals';

/** Everything the figures are worked out from. */
export interface StatsSources {
  readonly store: StoreContext;
  readonly finished: boolean;
  /** Customers who have come in so far. */
  readonly spawned: number;
  readonly customers: readonly Customer[];
  readonly checkouts: readonly Checkout[];
  readonly cashiers: readonly Cashier[];
  readonly guardians: readonly Guardian[];
  /** Staff away from their post filling shelves or clearing go-backs right now. */
  readonly restocking: number;
  readonly shelves: Shelves;
  readonly stockroom: Stockroom;
  readonly goBacks: GoBackPile;
  readonly backOfHouse: BackOfHouse;
  readonly orderDesk: OrderDesk;
  readonly security: Security;
  readonly forecourt: Forecourt;
  readonly incidents: Incidents;
  readonly day: Omit<DayStats, 'lockedOut' | 'cutShortAtClosing' | 'queuedAtOpening'>;
}

function laneStats({ store, checkouts }: StatsSources, kind: CheckoutKind): LaneStats {
  const lanes = checkouts.filter((checkout) => checkout.kind === kind);
  const busy = lanes.reduce((sum, checkout) => sum + checkout.busySeconds, 0);
  const { served, queueSeconds } = store.totals.lanes[kind];
  return {
    lanes: lanes.length,
    served,
    avgQueueSeconds: average(queueSeconds, served),
    utilisation: average(busy, lanes.length * store.clock),
  };
}

/** Wages so far, by kind of work. Staff are paid for every hour, busy or not. */
function wages(sources: StatsSources, mannedLanes: number) {
  const { store, guardians, security, backOfHouse, orderDesk, forecourt } = sources;
  const { cashierRestocking, guardianRestocking } = store.totals;
  const hours = store.clock / 3600;
  const { fillers } = backOfHouse;
  return {
    tills: (mannedLanes * hours - cashierRestocking / 3600) * ECONOMICS.cashierPerHour,
    shopFloor:
      (fillers * hours + (cashierRestocking + guardianRestocking) / 3600) *
      ECONOMICS.shopFloorPerHour,
    guardians: (guardians.length * hours - guardianRestocking / 3600) * ECONOMICS.guardianPerHour,
    security: security.guards.length * hours * ECONOMICS.securityPerHour,
    warehouse: (backOfHouse.workers.length - fillers) * hours * ECONOMICS.warehousePerHour,
    orders: orderDesk.staff.length * hours * ECONOMICS.shopFloorPerHour,
    forecourt: forecourt.wages,
    marshals: store.carPark.turning.marshals.wages(store.clock),
  };
}

export function buildStats(sources: StatsSources): StoreStats {
  const { store, customers, cashiers } = sources;
  const { totals, carPark } = store;
  const hours = store.clock / 3600;
  const self = laneStats(sources, CheckoutKind.Self);
  const manned = laneStats(sources, CheckoutKind.Manned);

  // Money is counted when a customer finishes paying, not when they reach the door.
  let revenue = totals.revenue + totals.deliveryRevenue;
  let goodsCost = totals.goodsCost + totals.deliveryGoodsCost;
  let promoDiscount = totals.promoDiscount;
  let promoSupplierFunded = totals.promoSupplierFunded;
  let shrinkage = totals.shrinkage + totals.stolen;
  let queuing = 0;
  for (const customer of customers) {
    if (customer.state === CustomerState.Queuing) queuing++;
    const paid =
      customer.state === CustomerState.Leaving || customer.state === CustomerState.AtGate;
    if (!paid) continue;
    revenue += customer.bill.revenue;
    goodsCost += customer.bill.goodsCost;
    promoDiscount += customer.bill.promoDiscount;
    promoSupplierFunded += customer.bill.promoSupplierFunded;
    shrinkage += customer.bill.shrinkageCost;
  }

  const pay = wages(sources, manned.lanes);
  const laborCost =
    pay.tills +
    pay.shopFloor +
    pay.guardians +
    pay.security +
    pay.warehouse +
    pay.orders +
    pay.forecourt +
    pay.marshals;
  const fuel = sources.forecourt.stats();
  const fuelMargin = fuel.litres * FUEL.marginPerLitre;
  const equipmentCost = self.lanes * hours * ECONOMICS.selfCheckoutPerHour;
  const commission = totals.deliveryRevenue * ECONOMICS.deliveryCommission;
  const incidents = sources.incidents.stats();

  return {
    clockSeconds: store.clock,
    finished: sources.finished,
    totalCustomers: sources.spawned,
    customersInStore: customers.length,
    customersServed: totals.departed - totals.abandoned,
    customersAbandoned: totals.abandoned,
    customersQueuing: queuing,
    avgTimeInStore: average(totals.timeInStore, totals.departed),
    avgQueueSeconds: average(totals.queueSeconds, totals.departed),
    totalRevenue: revenue,
    totalGoodsCost: goodsCost,
    totalPromoDiscount: promoDiscount,
    totalPromoSupplierFunded: promoSupplierFunded,
    totalOverheads: (store.clock / OVERHEADS.tradingSeconds) * OVERHEADS.dailyFixed,
    totalLaborCost: laborCost,
    totalGuardianCost: pay.guardians,
    totalSecurityCost: pay.security,
    totalWarehouseCost: pay.warehouse,
    totalEquipmentCost: equipmentCost,
    totalCommission: commission,
    totalShrinkage: shrinkage,
    netProfit:
      revenue -
      goodsCost -
      laborCost -
      equipmentCost -
      shrinkage -
      commission -
      totals.binnedCost -
      incidents.writtenOffCost +
      fuelMargin +
      promoSupplierFunded -
      (store.clock / OVERHEADS.tradingSeconds) * OVERHEADS.dailyFixed,
    interventions: sources.guardians.reduce((sum, guardian) => sum + guardian.interventions, 0),
    shelfFill: sources.shelves.fill,
    stockroomFill: sources.stockroom.fill('ambient'),
    freezerFill: sources.stockroom.fill('frozen'),
    spills: totals.spills,
    spillsMopped: totals.spillsMopped,
    lorriesUnloaded: totals.lorries,
    missedSales: totals.missedSales,
    wages: pay,
    traffic: {
      parked: carPark.parked,
      avgDelaySeconds: average(carPark.delaySeconds, carPark.parked),
      waiting: carPark.waitingForSpace,
      turnedAway: carPark.turnedAway,
      drovePast: carPark.turning.drovePast,
      avgParkingSeconds: average(carPark.turning.parkingSeconds, carPark.turning.parkedHere),
      roadQueue: carPark.turning.queueOnRoad(carPark.offRoad),
      longestRoadQueue: carPark.longestRoadQueue,
      full: carPark.turning.full,
      tookBus: carPark.tookBus,
      tookTaxi: carPark.tookTaxi,
    },
    toiletRollFill: sources.shelves.toiletRollFill,
    staff: {
      onTills: cashiers.filter((each) => each.checkout.staffed).length,
      restocking: sources.restocking,
      onBreak: cashiers.filter(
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
    medical: {
      customersIll: totals.customersIll,
      staffIll: totals.staffIll,
      ambulanceCalls: totals.ambulanceCalls,
      avgResponseSeconds: average(totals.responseSeconds, totals.ambulancesArrived),
      firstAidSeconds: totals.firstAidSeconds,
    },
    deliveries: sources.orderDesk.stats(),
    tempers: {
      rows: totals.rows,
      stormedOut: totals.stormedOut,
      staffUpset: totals.staffUpset,
    },
    mood: {
      inStore:
        customers.length === 0
          ? null
          : customers.reduce((sum, customer) => sum + customer.mood, 0) / customers.length,
      leaving: totals.departed === 0 ? null : totals.moodOnLeaving / totals.departed,
      wontReturn: totals.wontReturn,
    },
    walkOuts: {
      balked: totals.balked,
      reneged: totals.reneged,
      turnedRound: totals.turnedRound,
      switched: totals.switched + customers.reduce((sum, customer) => sum + customer.switches, 0),
      value: totals.walkedOutValue,
      goBacks: totals.goBacks,
      onFloor: sources.goBacks.items.length,
      itemsReturned: totals.itemsReturned,
      itemsBinned: totals.itemsBinned,
      binnedCost: totals.binnedCost,
      staffSeconds: totals.goBackSeconds,
      futureSpendLost: totals.futureSpendLost,
    },
    fuel,
    day: {
      ...sources.day,
      queuedAtOpening: carPark.longestLine,
      lockedOut: totals.lockedOut,
      cutShortAtClosing: totals.closingCutShort,
    },
    incidents,
    access: {
      customers: totals.mobilityCustomers,
      gaveUp: totals.gaveUpSelf,
      helped: totals.reachHelp,
    },
    lanes: { [CheckoutKind.Self]: self, [CheckoutKind.Manned]: manned },
  };
}
