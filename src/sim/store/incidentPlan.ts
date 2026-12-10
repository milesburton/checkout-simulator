import { EVENT_INCIDENTS, RANDOM_INCIDENTS } from '../../data';
import { createRng, randomExponential, randomRange, weightedChoice } from '../../utils';
import { runStart, tradingSeconds } from '../day';
import { Incident } from '../types';
import type { IncidentSpell, SimConfig } from '../types';

/** Separate from every other generator, so that planning incidents changes nothing else. */
const CHOSEN_SEED = 0x6b43a9b5;
const RANDOM_SEED = 0x2f9be6cd;

/**
 * The incidents a run will have, in order, in seconds since the start of the run. The one chosen as
 * the event starts when the settings say (or at a time picked from the seed), and random ones follow
 * the seed at a low rate. One incident at a time: any that would start during another is dropped.
 */
export function planIncidents(config: SimConfig): IncidentSpell[] {
  const start = runStart(config);
  const opening = config.opensAt * 3600 - start;
  const closing = tradingSeconds(config);
  const spells: IncidentSpell[] = [];

  const chosen = EVENT_INCIDENTS[config.event];
  if (chosen) {
    const length = config.incidentHours * 3600;
    const at =
      config.incidentAt === null
        ? randomRange(createRng(config.seed ^ CHOSEN_SEED), opening, closing)
        : Math.max(0, config.incidentAt * 3600 - start);
    if (at < closing) spells.push({ kind: chosen, from: at, to: at + length });
  }

  if (config.randomIncidents) {
    const rng = createRng(config.seed ^ RANDOM_SEED);
    const kinds = Object.values(Incident).map(
      (kind) => [kind, RANDOM_INCIDENTS.weights[kind]] as const,
    );
    for (let at = opening; ;) {
      at += randomExponential(rng, 3600 / RANDOM_INCIDENTS.perHour);
      if (at >= closing) break;
      const kind = weightedChoice(rng, kinds);
      const hours = randomRange(rng, ...RANDOM_INCIDENTS.hours[kind]);
      spells.push({ kind, from: at, to: at + hours * 3600 });
    }
  }

  spells.sort((a, b) => a.from - b.from);
  const kept: IncidentSpell[] = [];
  for (const spell of spells) {
    const last = kept[kept.length - 1];
    if (!last || spell.from >= last.to) kept.push(spell);
  }
  return kept;
}
