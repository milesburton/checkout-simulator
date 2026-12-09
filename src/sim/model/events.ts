import type { HelpReason } from './checkouts';
import type { CustomerMetrics, CustomerProfile } from './customers';
import type { ThiefKind } from './security';
import type { StoreStats } from './stats';

/** Events the store emits for the page. */

export interface SimEvents {
  scan: { lane: number };
  error: { lane: number; reason: HelpReason };
  guardianArrival: { guardian: number; lane: number };
  customerEntered: { id: number; profile: CustomerProfile };
  customerLeft: CustomerMetrics;
  /** A customer loses their temper with a member of staff. */
  row: { customer: number; lane: number };
  alarm: { thief: number; kind: ThiefKind };
  /** Something worth telling the viewer about. */
  notice: { text: string; clock: number };
  finished: StoreStats;
}
