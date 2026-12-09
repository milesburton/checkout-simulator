import { describe, expect, it } from 'vitest';
import { Store } from '../../src/sim/Store';
import { TRADING } from '../../src/data';
import { ANNOYED_AFTER, thoughtFor } from '../../src/sim/thoughts';
import { HelpReason } from '../../src/sim/types';

describe('thoughts', () => {
  it.each(Object.values(HelpReason))('turns annoyed when a wait for %s drags on', (reason) => {
    const early = thoughtFor(reason, 0);
    const late = thoughtFor(reason, ANNOYED_AFTER);
    expect(early.annoyed).toBe(false);
    expect(late.annoyed).toBe(true);
    expect(late.text).not.toBe(early.text);
  });

  it('can time the wait from the moment the lane locked', () => {
    const store = new Store({ opensAt: 12, selfCheckoutRatio: 1, guardians: 0 });
    const lockedAt = new Map<number, number>();
    store.events.on('error', ({ lane }) => lockedAt.set(lane, store.clock));
    store.advance(TRADING.before + 600);
    const locked = store.checkouts.filter((checkout) => checkout.help);
    expect(locked.length).toBeGreaterThan(0);
    for (const { help, lane } of locked) expect(help?.raisedAt).toBe(lockedAt.get(lane));
  });
});
