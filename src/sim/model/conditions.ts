import type { CustomerProfile } from './customers';
import type { Category } from './floor';

/** Weather, seasons, special events and the time of day, and what each changes. */

export enum Weather {
  Fine = 'Fine',
  Rain = 'Rain',
  Snow = 'Snow',
  Cold = 'Cold',
  Hot = 'Hot',
}

export enum Season {
  Normal = 'Normal',
  Christmas = 'Christmas',
}

export enum StoreEvent {
  None = 'None',
  PanicBuying = 'Panic buying (Covid-19)',
  /** Like September 2021: few tankers, and drivers queue for fuel they do not need. */
  PetrolCrisis = 'Petrol crisis (2021)',
  /** Incidents: they start at a set time and last for a set while. See model/incidents. */
  CardOutage = 'Card payments down (cash only)',
  CyberAttack = 'Cyber attack',
  PowerCut = 'Power cut',
  FreezerFailure = 'Freezer failure',
  CheckoutFault = 'Self-checkout fault',
}

/** What a kind of weather, a season or an event changes. Anything left out stays as it is. */
export interface Effects {
  arrivals?: number;
  basketSize?: number;
  alcohol?: number;
  errors?: number;
  driving?: number;
  walking?: number;
  deliveries?: number;
  tolerance?: number;
  hurry?: number;
  theft?: number;
  lorryGap?: number;
  reluctance?: number;
  wetFloor?: boolean;
  profiles?: Partial<Record<CustomerProfile, number>>;
  demand?: Partial<Record<Category, number>>;
}

/** What it is like outside. `sky` and `ground` run from 0 to 1 as one kind of weather replaces another. */
export interface Sky {
  now: Weather;
  before: Weather;
  sky: number;
  ground: number;
  /** The next change, if there is one before the end of the run. */
  next: { weather: Weather; inSeconds: number } | null;
}

export enum DayPhase {
  BeforeOpening = 'Not open yet',
  Open = 'Open',
  ClosingSoon = 'Closing soon',
  Closed = 'Closed',
}
