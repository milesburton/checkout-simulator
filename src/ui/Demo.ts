import { SCENARIOS } from '../data';
import type { Store } from '../sim/Store';

export const DEMO_SPEED = 120;
/** Seconds of real time the summary stays visible before auto-advancing. */
export const DEMO_PAUSE_SECONDS = 8;

/**
 * Rotates through SCENARIOS in order. When active it listens for the store's
 * finished event and resets to the next scenario after DEMO_PAUSE_SECONDS,
 * giving the day-summary overlay time to be read.
 */
export class Demo {
  active = false;
  scenarioIndex = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly store: Store,
    private readonly onToggle: (active: boolean) => void,
    private readonly onAdvance: () => void = () => undefined,
  ) {
    store.events.on('finished', () => {
      if (!this.active) return;
      this.scheduleAdvance();
    });
  }

  toggle(): void {
    this.active = !this.active;
    if (!this.active) this.cancel();
    this.onToggle(this.active);
  }

  /** Cancel any pending auto-advance (called when the user manually resets). */
  cancel(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleAdvance(): void {
    this.cancel();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.advance();
    }, DEMO_PAUSE_SECONDS * 1000);
  }

  private advance(): void {
    this.scenarioIndex = (this.scenarioIndex + 1) % SCENARIOS.length;
    const scenario = SCENARIOS[this.scenarioIndex];
    if (!scenario) return;
    this.onAdvance();
    this.store.reset({ ...scenario.config, seed: Date.now() });
  }
}
