import { TRADING } from '../data';
import { clamp } from '../utils';

/** Opening hours, in hours since midnight. */
export interface Hours {
  opensAt: number;
  closesAt: number;
}

const HOUR = 3600;

/** Seconds since midnight at which a run starts: a little before the doors open. */
export function runStart({ opensAt }: Hours): number {
  return opensAt * HOUR - TRADING.before;
}

/** Seconds from the start of a run to closing time. */
export function tradingSeconds(hours: Hours): number {
  return hours.closesAt * HOUR - runStart(hours);
}

/**
 * Customers arriving at this time of day, as a share of the busiest time. Smooth from hour to hour.
 * Early birds wait outside before opening, and nobody new comes once the doors have shut.
 */
export function footfallAt(secondOfDay: number, hours: Hours): number {
  if (secondOfDay >= hours.closesAt * HOUR) return 0;
  if (secondOfDay < hours.opensAt * HOUR) return TRADING.early;
  const { footfall } = TRADING;
  const at = secondOfDay / HOUR - 0.5;
  const hour = Math.floor(at);
  const share = at - hour;
  const value = (h: number): number => footfall[clamp(h, 0, footfall.length - 1)];
  return value(hour) + (value(hour + 1) - value(hour)) * share;
}

/** How much more (or less) common lunch shoppers are at this time of day. */
export function lunchAt(secondOfDay: number): number {
  const { from, to, rush, otherwise } = TRADING.lunch;
  const hour = secondOfDay / HOUR;
  return hour >= from && hour < to ? rush : otherwise;
}

/** A time of day as it reads on a clock, such as 07:05. */
export function clockFace(secondOfDay: number): string {
  const minutes = Math.floor(secondOfDay / 60);
  const hh = Math.floor(minutes / 60) % 24;
  return `${String(hh).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
