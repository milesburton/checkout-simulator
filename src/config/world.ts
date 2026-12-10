import { Season, Weather, StoreEvent } from '../sim/types';
import type { SimConfig } from '../sim/types';

/** The map, the camera, the clock, and the settings a run starts with. */

/** Edge length of a tile in flat floor artwork, before it is projected. */
export const TILE_SIZE = 32;

/** Half the width and height of the diamond a tile becomes in the isometric view, in pixels. */
export const ISO_HALF_WIDTH = 24;

export const ISO_HALF_HEIGHT = 12;

export const MIN_ZOOM = 0.5;

export const MAX_ZOOM = 3;

/** Simulated seconds per engine tick. */
export const STEP_SECONDS = 0.1;

/** The shop floor. Staff rooms take up the rest of the width. */
export const SHOP_WIDTH = 46;

export const MAP_WIDTH = 56;

export const MAP_HEIGHT = 32;

/** What the camera can look at: the store, the car park, the road and the lorry yard. */
export const SITE = { left: -72, right: 78, top: 0, bottom: 84 } as const;

/** Checkout positions along the front of the store. */
export const LANE_COUNT = 16;

export const MAX_GUARDIANS = 6;

export const MAX_SECURITY_GUARDS = 4;

export const MAX_SHELF_FILLERS = 6;

export const MAX_ORDER_STAFF = 4;

/** One at the turning into the car park, and one in the lanes. */
export const MAX_MARSHALS = 2;

export const DEFAULT_CONFIG: Readonly<SimConfig> = {
  customersPerMinute: 10,
  selfCheckoutRatio: 0.5,
  guardians: 1,
  shelfFillers: 2,
  orderStaff: 2,
  marshals: 0,
  foodToGo: true,
  receiptGate: true,
  securityGuards: 1,
  deliveriesPerHour: 12,
  lorriesPerHour: 2,
  weather: Weather.Fine,
  changeableWeather: true,
  season: Season.Normal,
  event: StoreEvent.None,
  incidentAt: 11,
  incidentHours: 2,
  incidentChance: 0,
  purchaseLimit: false,
  fuelLimit: false,
  opensAt: 7,
  closesAt: 22,
  seed: 20261208,
};

/** Simulated seconds per real second when the page loads. A tile is about a metre, so 1 is real life. */
export const DEFAULT_SPEED = 5;

/** Fastest speed on the slider: a whole trading day in a few minutes. */
export const MAX_SPEED = 300;
