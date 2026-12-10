import { CheckoutKind } from '../types';

export interface LaneTotals {
  served: number;
  queueSeconds: number;
}

/** Running totals over customers who have left, so getStats() stays cheap every frame. */
export interface Totals {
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
  customersIll: number;
  staffIll: number;
  ambulanceCalls: number;
  /** Ambulances that have arrived, and the seconds they took between them. */
  ambulancesArrived: number;
  responseSeconds: number;
  firstAidSeconds: number;
  /** Seconds of till and guardian staff time spent filling shelves. */
  cashierRestocking: number;
  guardianRestocking: number;
  couriers: number;
  collected: number;
  cancelled: number;
  courierWait: number;
  deliveryRevenue: number;
  deliveryGoodsCost: number;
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
  goodsCost: number;
  promoDiscount: number;
  promoSupplierFunded: number;
  shrinkage: number;
  lanes: Record<CheckoutKind, LaneTotals>;
}

export function emptyTotals(): Totals {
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
    customersIll: 0,
    staffIll: 0,
    ambulanceCalls: 0,
    ambulancesArrived: 0,
    responseSeconds: 0,
    firstAidSeconds: 0,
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
    deliveryGoodsCost: 0,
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
    goodsCost: 0,
    promoDiscount: 0,
    promoSupplierFunded: 0,
    shrinkage: 0,
    lanes: {
      [CheckoutKind.Self]: { served: 0, queueSeconds: 0 },
      [CheckoutKind.Manned]: { served: 0, queueSeconds: 0 },
    },
  };
}

export const average = (sum: number, count: number): number => (count === 0 ? 0 : sum / count);
