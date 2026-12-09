import type { TileMap } from '../../tileMap';
import type { CarPark } from '../CarPark';
import type { Conditions } from '../conditions';
import type { SimConfig } from '../types';
import type { Totals } from './totals';

/** What the store's departments share: the time, the layout, the settings and the running totals. */
export interface StoreContext {
  readonly clock: number;
  readonly map: TileMap;
  readonly config: SimConfig;
  /** Changes with the weather. */
  readonly conditions: Conditions;
  readonly carPark: CarPark;
  readonly totals: Totals;
  /** A line in the news feed. */
  notice(text: string): void;
}

/** The store as its departments see it: read live, so it is always up to date. */
export class LiveContext implements StoreContext {
  constructor(
    private readonly source: Pick<
      StoreContext,
      'clock' | 'map' | 'config' | 'conditions' | 'carPark'
    >,
    private readonly ledger: () => Totals,
    readonly notice: (text: string) => void,
  ) {}

  get clock(): number {
    return this.source.clock;
  }

  get map(): TileMap {
    return this.source.map;
  }

  get config(): SimConfig {
    return this.source.config;
  }

  get conditions(): Conditions {
    return this.source.conditions;
  }

  get carPark(): CarPark {
    return this.source.carPark;
  }

  get totals(): Totals {
    return this.ledger();
  }
}
