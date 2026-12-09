import { MOBILITY, PROFILES, QUEUE, SELF_CHECKOUT_ITEM_LIMIT } from '../../data';
import type { Checkout } from '../Checkout';
import type { Conditions } from '../conditions';
import type { Customer } from '../Customer';
import { CheckoutKind } from '../types';
import type { Point } from '../types';

/** Perceived cost of a lane in seconds: waiting, service, walking and reluctance. */
function laneCost(customer: Customer, checkout: Checkout, conditions: Conditions): number {
  const items = customer.basket.length;
  const { x, y } = checkout.line.slot(checkout.queue.length);
  const walk = Math.hypot(x - customer.position.x, y - customer.position.y) / customer.speed;
  const reluctance =
    checkout.kind === CheckoutKind.Self
      ? PROFILES[customer.profile].selfCheckoutReluctance +
        MOBILITY[customer.mobility].reluctance +
        conditions.reluctance
      : 0;
  return checkout.line.estimateWait() + checkout.estimateService(items) + walk + reluctance;
}

function tillsOnly(customer: Customer): boolean {
  return customer.basket.length > SELF_CHECKOUT_ITEM_LIMIT || customer.tillsOnly;
}

/** The lane with the lowest perceived cost. */
export function chooseCheckout(
  customer: Customer,
  checkouts: readonly Checkout[],
  conditions: Conditions,
): Checkout {
  const open = checkouts.filter((checkout) => checkout.accepting);
  const manned = open.filter((checkout) => checkout.kind === CheckoutKind.Manned);
  const options = tillsOnly(customer) && manned.length > 0 ? manned : open;
  return options.reduce((best, option) =>
    laneCost(customer, option, conditions) < laneCost(customer, best, conditions) ? option : best,
  );
}

/** Where to wait for the best manned till, for somebody leaving a self-checkout. */
export function tillStaging(
  customer: Customer,
  checkouts: readonly Checkout[],
  conditions: Conditions,
): Point | null {
  const tills = checkouts.filter(
    (checkout) => checkout.accepting && checkout.kind === CheckoutKind.Manned,
  );
  if (tills.length === 0) return null;
  const best = tills.reduce((a, b) =>
    laneCost(customer, b, conditions) < laneCost(customer, a, conditions) ? b : a,
  );
  return best.line.slot(best.queue.length);
}

/** A lane quick enough to be worth moving to, given `remaining` seconds left where they are. */
export function quickerLane(
  customer: Customer,
  remaining: number,
  checkouts: readonly Checkout[],
  conditions: Conditions,
): Checkout | null {
  const line = customer.checkout?.line;
  const options = checkouts.filter(
    (checkout) =>
      checkout.accepting &&
      checkout.line !== line &&
      (!tillsOnly(customer) || checkout.kind === CheckoutKind.Manned),
  );
  if (options.length === 0) return null;
  const costs = options.map((checkout) => ({
    checkout,
    cost: laneCost(customer, checkout, conditions),
  }));
  const best = costs.reduce((a, b) => (b.cost < a.cost ? b : a));
  return best.cost < remaining - QUEUE.switchGain ? best.checkout : null;
}
