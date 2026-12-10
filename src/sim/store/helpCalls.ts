import type { Checkout, HelpRequest } from '../Checkout';
import { MOBILITY_NAMES } from '../thoughts';
import { HelpReason } from '../types';
import type { StoreContext } from './context';

/** A self-checkout has locked: the call joins the queue for help, and is counted and reported. */
export function callForHelp(
  store: StoreContext,
  { help, current, lane }: Checkout,
  reason: HelpReason,
  requests: HelpRequest[],
): void {
  if (help) requests.push(help);
  if (reason === HelpReason.Reach) {
    store.totals.reachHelp++;
    const who = current ? MOBILITY_NAMES[current.mobility] : 'Somebody';
    store.notice(`${who} cannot reach self-checkout ${lane + 1}: waiting for staff`);
  }
  if (reason !== HelpReason.Suspicion) return;
  store.totals.suspects++;
  if (!current?.wasGuilty) store.totals.wronglySuspected++;
  store.notice(`Suspected theft at self-checkout ${lane + 1}: staff diverted`);
}
