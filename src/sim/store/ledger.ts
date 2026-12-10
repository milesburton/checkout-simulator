import { RETURN_BUSINESS } from '../../data';
import type { Customer } from '../Customer';
import { CustomerProfile } from '../types';
import type { CustomerMetrics } from '../types';
import type { Totals } from './totals';

/** What somebody carries out to the car park. Anybody who walked out left their trolley behind. */
export interface CarriedOut {
  trolley: boolean;
  bag: boolean;
  items: number;
}

/** Adds somebody who has left to the running totals, and says what they carry out. */
export function recordDeparture(
  totals: Totals,
  customer: Customer,
  metrics: CustomerMetrics,
): CarriedOut {
  totals.departed++;
  totals.timeInStore += metrics.timeInStore;
  totals.queueSeconds += metrics.queueSeconds;
  totals.revenue += metrics.grossRevenue;
  totals.goodsCost += metrics.goodsCost;
  totals.promoDiscount += metrics.promoDiscount;
  totals.promoSupplierFunded += metrics.promoSupplierFunded;
  totals.shrinkage += metrics.shrinkageCost;
  totals.moodOnLeaving += metrics.mood;
  if (metrics.wontReturn) {
    totals.wontReturn++;
    totals.futureSpendLost += metrics.basketValue * RETURN_BUSINESS.visitsPerYear;
  }
  totals.switched += metrics.switches;
  if (metrics.servedBy) {
    totals.lanes[metrics.servedBy].served++;
    totals.lanes[metrics.servedBy].queueSeconds += metrics.queueSeconds;
  } else {
    totals.abandoned++;
  }
  if (customer.abandoned && customer.angry) totals.stormedOut++;
  const trolley = customer.profile === CustomerProfile.Bulk && !customer.abandoned;
  const items = customer.abandoned ? 0 : customer.basket.length;
  return { trolley, bag: !trolley && items > 0, items };
}
