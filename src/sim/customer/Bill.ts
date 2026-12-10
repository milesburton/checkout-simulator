import { ECONOMICS } from '../../data';
import type { CatalogItem } from '../types';

/**
 * What a customer's shopping comes to at the checkout: what they paid, and the cost price of
 * anything that slipped through unpaid. Items missed at the scanner are paid for in the end if staff
 * catch them.
 */
export class Bill {
  /** Takings so far. */
  revenue = 0;
  /** Cost price of the items that would leave unpaid. */
  shrinkageCost = 0;

  /** Retail value of the items missed at the scanner. */
  private unpaid = 0;

  /** The next item over the scanner, paid for or missed. */
  add(item: CatalogItem, missed: boolean): void {
    if (missed) {
      this.unpaid += item.price;
      this.shrinkageCost += item.price * (1 - ECONOMICS.grossMargin);
    } else {
      this.revenue += item.price;
    }
  }

  /** Pays for anything that was missed. */
  settle(): void {
    this.revenue += this.unpaid;
    this.unpaid = 0;
    this.shrinkageCost = 0;
  }
}
