import type { CatalogItem } from '../types';

/**
 * What a customer's shopping comes to at the checkout: what they paid, the goods cost to the store,
 * and the cost price of anything that slipped through unpaid.
 */
export class Bill {
  /** Takings so far (at the shelf price, after any promotional discount). */
  revenue = 0;
  /** Goods cost of everything scanned. */
  goodsCost = 0;
  /** Cost price of items that would leave unpaid. */
  shrinkageCost = 0;
  /** Total promotional discount given to the customer. */
  promoDiscount = 0;
  /** Share of that discount funded by suppliers. */
  promoSupplierFunded = 0;

  /** Retail value of the items missed at the scanner. */
  private unpaid = 0;

  /** The next item over the scanner, paid for or missed. */
  add(item: CatalogItem, missed: boolean): void {
    const discount = item.offer ? item.price * item.offer : 0;
    const sold = item.price - discount;
    if (missed) {
      this.unpaid += sold;
      this.shrinkageCost += item.cost;
    } else {
      this.revenue += sold;
      this.goodsCost += item.cost;
      if (discount > 0) {
        this.promoDiscount += discount;
        this.promoSupplierFunded += discount * (item.supplierFunded ?? 0);
      }
    }
  }

  /** Pays for anything that was missed. */
  settle(): void {
    this.revenue += this.unpaid;
    this.unpaid = 0;
    this.shrinkageCost = 0;
  }
}
