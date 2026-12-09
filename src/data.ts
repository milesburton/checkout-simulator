import {
  Category,
  CustomerProfile,
  Mobility,
  Season,
  VehicleKind,
  Weather,
  StoreEvent,
} from './sim/types';
import type { CatalogItem, Effects, MobilitySpec, ProfileSpec, SimConfig } from './sim/types';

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

export const DEFAULT_CONFIG: Readonly<SimConfig> = {
  customersPerMinute: 10,
  selfCheckoutRatio: 0.5,
  guardians: 1,
  shelfFillers: 2,
  orderStaff: 2,
  foodToGo: true,
  receiptGate: true,
  securityGuards: 1,
  deliveriesPerHour: 12,
  lorriesPerHour: 2,
  weather: Weather.Fine,
  changeableWeather: true,
  season: Season.Normal,
  event: StoreEvent.None,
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

/**
 * The trading day. A run starts shortly before the doors open, with the first customers queuing
 * outside, and ends once the last customer has left after closing. Illustrative figures.
 */
export const TRADING = {
  /** Seconds before opening that a run starts. */
  before: 600,
  /**
   * Arrivals in each hour of the day (0 is midnight), as a share of the busiest time. A typical
   * weekday: quiet first thing, a lunchtime rush, and a bigger peak after work.
   */
  footfall: [
    0.05, 0.03, 0.02, 0.02, 0.03, 0.1, 0.2, 0.35, 0.5, 0.55, 0.65, 0.8, 1, 0.9, 0.65, 0.7, 0.85, 1,
    0.9, 0.6, 0.4, 0.25, 0.15, 0.08,
  ],
  /** Early birds who wait outside for the doors, as a share of the busiest rate. */
  early: 0.15,
  /** Seconds between each person let in when the doors open. */
  letIn: 0.8,
  /** Lunch shoppers are this many times as common over lunch, and this share as common otherwise. */
  lunch: { from: 11.5, to: 14, rush: 2.5, otherwise: 0.5 },
  /** Seconds before closing that customers are told the store is about to close. */
  announce: 900,
  /** If the last customers have still not gone this long after closing, the run ends anyway. */
  overrun: 3 * 3600,
} as const;

/** Money assumptions, in pounds. Illustrative figures, not sourced from a retailer. */
export const ECONOMICS = {
  /** Share of the retail price left after paying for the goods. */
  grossMargin: 0.25,
  /** Hourly cost of each kind of work. Time that till staff spend filling shelves is shop-floor work. */
  shopFloorPerHour: 13,
  cashierPerHour: 14.5,
  guardianPerHour: 15,
  securityPerHour: 15.5,
  warehousePerHour: 17,
  /** Purchase, maintenance and software for one self-checkout, spread per trading hour. */
  selfCheckoutPerHour: 1.5,
  /** Share of a delivery order's value that the app keeps. */
  deliveryCommission: 0.15,
} as const;

/** Speeds in tiles per second and durations in seconds. */
export const TIMING = {
  customerSpeed: [1.1, 1.6],
  guardianSpeed: 1.8,
  guardianPause: [2, 4],
  /** Jobs between call-outs. Any of them is dropped as soon as a light goes red. */
  guardianJob: [10, 25],
  selfScan: [3, 6],
  mannedScan: [1.5, 2.8],
  selfPayment: [12, 28],
  mannedPayment: [15, 35],
  mannedAgeCheck: 6,
  misBagHelp: [6, 14],
  forgottenScanHelp: [10, 22],
  ageCheckHelp: [8, 16],
  suspicionHelp: [90, 180],
  /** Staff lean in to scan and bag for somebody who cannot reach. */
  reachHelp: [25, 50],
  /** With no guardians on shift, a manager eventually comes over. */
  noGuardianDelay: 120,
} as const;

/** Per-item probabilities at the checkout. */
export const ERRORS = {
  misBag: 0.012,
  forgottenScan: 0.012,
  /** Chance that the machine notices a forgotten scan, plus a deterrent effect per guardian. */
  detectionBase: 0.4,
  detectionPerGuardian: 0.1,
  /** Knowing that a receipt is needed to get out makes people more careful. */
  detectionGate: 0.1,
  detectionMax: 0.85,
  /** Cashiers miss items too, just far less often. */
  mannedMissed: 0.001,
} as const;

export const STOCK = {
  /** Items one shelf tile holds. */
  shelfCapacity: 30,
  /** How full shelves are at opening time. */
  opening: [0.45, 1],
  /** Below this share a shelf goes on the restocking list. */
  restockBelow: 0.45,
  /** Once a whole department is below this, restocking goes ahead however long the queues are. */
  urgentBelow: 0.25,
  /** Items on one cage from the stockroom. */
  cageSize: 120,
  loadSeconds: 40,
  /** If the warehouse team has already made up a cage. */
  readyCageSeconds: 10,
  itemsPerSecond: 2,
  /** Each member of staff restocking is expected to keep up with this many low shelves. */
  lowShelvesPerPerson: 14,
} as const;

/** Behind the scenes. Lorries bring full pallets and take the empties away again. */
export const WAREHOUSE = {
  staff: 2,
  /** Items the racks and the walk-in freezer hold, and how full they are at opening time. */
  capacity: { ambient: 7600, frozen: 1400 },
  openingFill: 0.5,
  palletSize: 240,
  palletsPerLorry: 16,
  frozenPallets: 2,
  /** Seconds to get a pallet on or off the lorry, and to put its contents away. */
  lift: 8,
  putAway: 25,
  speed: 1.2,
  /** Between lorries the team mops up spills, cleans, and makes up cages for the shop floor. */
  cleaning: [30, 70],
  mopping: [40, 80],
  makeUpCage: 60,
  readyCages: 3,
  spillsPerHour: 10,
  /** How often an idle shelf filler looks again for low shelves. */
  fillerWait: 5,
  /** Seconds after opening that the first lorry docks, and how early one comes into view. */
  firstLorry: 420,
  notice: 100,
} as const;

/**
 * Weather and season. All multipliers, except `reluctance`, which is extra seconds of waiting people
 * would accept to avoid a self-checkout. Illustrative, like the rest of the figures here.
 */
export const WEATHERS: Readonly<Record<Weather, Effects>> = {
  [Weather.Fine]: {},
  // Fewer people pop out for lunch, more have it delivered, and whoever does come drives.
  [Weather.Rain]: {
    arrivals: 0.88,
    driving: 1.25,
    deliveries: 1.6,
    walking: 1.15,
    reluctance: 8,
    wetFloor: true,
    profiles: { [CustomerProfile.Lunch]: 0.65 },
    demand: { [Category.FoodToGo]: 1.1, [Category.Grocery]: 1.2, [Category.Produce]: 0.85 },
  },
  // Few trips but big ones, stocking up on bread and milk. Lorries struggle to get through. The big
  // shops fill the manned lanes, which pushes everybody else towards the self-checkouts.
  [Weather.Snow]: {
    arrivals: 0.7,
    basketSize: 1.4,
    driving: 0.8,
    deliveries: 1.3,
    walking: 0.75,
    lorryGap: 1.7,
    reluctance: 25,
    wetFloor: true,
    profiles: { [CustomerProfile.Lunch]: 0.4, [CustomerProfile.Bulk]: 1.6 },
    demand: {
      [Category.Bakery]: 2.5,
      [Category.Dairy]: 2.2,
      [Category.Grocery]: 1.6,
      [Category.Frozen]: 0.5,
    },
  },
  [Weather.Cold]: {
    arrivals: 0.95,
    deliveries: 1.2,
    driving: 1.1,
    reluctance: 10,
    profiles: { [CustomerProfile.Lunch]: 0.85 },
    demand: { [Category.Grocery]: 1.4, [Category.Bakery]: 1.2, [Category.Frozen]: 0.7 },
  },
  // Small baskets of drinks, ice cream and salad, and more alcohol, so more age checks.
  [Weather.Hot]: {
    arrivals: 1.1,
    basketSize: 0.85,
    alcohol: 1.4,
    driving: 0.9,
    walking: 0.9,
    tolerance: 0.8,
    hurry: 0.9,
    reluctance: -5,
    profiles: { [CustomerProfile.Lunch]: 1.4, [CustomerProfile.Alcohol]: 1.6 },
    demand: {
      [Category.Produce]: 1.4,
      [Category.Snacks]: 1.8,
      [Category.Frozen]: 2,
      [Category.Grocery]: 0.7,
      [Category.Bakery]: 0.8,
    },
  },
};

export const SEASONS: Readonly<Record<Season, Effects>> = {
  [Season.Normal]: {},
  // More people with fuller baskets. Awkward shapes, security tags and occasional shoppers who do
  // not know the machines all make self-checkouts go wrong more often.
  [Season.Christmas]: {
    arrivals: 1.2,
    basketSize: 1.25,
    alcohol: 1.6,
    errors: 1.8,
    deliveries: 1.2,
    tolerance: 0.8,
    // Everybody is in a hurry.
    hurry: 1.25,
    theft: 1.5,
    profiles: { [CustomerProfile.Bulk]: 1.2, [CustomerProfile.Alcohol]: 1.3 },
    demand: { [Category.Snacks]: 1.6, [Category.Chilled]: 1.4, [Category.Produce]: 1.2 },
  },
};

export const STAFF = {
  speed: 1.5,
  /** Every cashier gets one break in this many seconds, staggered so they do not all go at once. */
  breakEvery: 120 * 60,
  breakLength: 15 * 60,
  /** Share of manned lanes that stay open whatever else needs doing. */
  minimumOpen: 0.5,
  /**
   * Nobody is pulled off a till for restocking while queues are longer than this on average, unless
   * a department is about to sell out.
   */
  longQueue: 2,
} as const;

/** The barrier at the exit of the self-checkouts. */
export const GATE = {
  scan: [2, 5],
  /** Crumpled or missing receipts. */
  failure: 0.06,
  failureDelay: [8, 18],
} as const;

export const THEFT = {
  thievesPerHour: 8,
  trolleyDashShare: 0.35,
  shoplifterItems: [2, 4],
  dashItems: [10, 18],
  stops: 2,
  runningSpeed: 3,
  guardSpeed: 2.5,
  /** Chance of being noticed each time something is taken. */
  noticedByChance: 0.05,
  noticedOnCamera: 0.25,
  noticedByNearbyStaff: 0.4,
  /** Chance that a guard who gets close enough holds on to them. */
  catchShoplifter: 0.9,
  catchDash: 0.6,
  /** Chance that a self-checkout customer is stopped, having paid for everything or not. */
  suspectInnocent: 0.006,
  suspectGuilty: 0.15,
  /** Chance that the police are called to a suspect at the machine, guilty or not. */
  policeIfGuilty: 1,
  policeIfInnocent: 0.4,
  /** How long a guardian waits for security before dealing with a suspect alone. */
  waitForSecurity: 60,
} as const;

/** Called whenever security catches a thief. The guard cannot leave until they have finished. */
export const POLICE = {
  /** Seconds from the call until officers walk in. Optimistic: real forces often take far longer. */
  response: [240, 600],
  statement: [90, 180],
  speed: 1.6,
  /** Seconds before walking in that the car comes into view, and that they get out of it. */
  drive: 50,
  getOut: 8,
} as const;

/** How shoppers react to the police. Each one reacts once per visit, if they come close enough. */
export const ALARM = {
  radius: 8,
  /** Chance of walking out at once, and otherwise of skipping the rest of the shopping list. */
  walkOut: 0.12,
  cutShort: 0.3,
} as const;

/** How the weather changes during a run. */
export const FORECAST = {
  /** Seconds that each spell lasts. */
  spell: [420, 1200],
  /** Seconds for the sky to change, and for the ground to dry out or turn white. */
  fade: 60,
  ground: 240,
  /** What can follow each kind of weather, and how likely it is. There is no hot spell at Christmas. */
  next: {
    [Weather.Fine]: [
      [Weather.Rain, 5],
      [Weather.Cold, 2],
      [Weather.Hot, 2],
    ],
    [Weather.Rain]: [
      [Weather.Fine, 5],
      [Weather.Cold, 2],
    ],
    [Weather.Cold]: [
      [Weather.Fine, 3],
      [Weather.Rain, 3],
      [Weather.Snow, 2],
    ],
    [Weather.Snow]: [[Weather.Cold, 1]],
    [Weather.Hot]: [
      [Weather.Fine, 3],
      [Weather.Rain, 2],
    ],
  } as Readonly<Record<Weather, readonly (readonly [Weather, number])[]>>,
} as const;

/** Orders placed through a delivery app and collected by a courier. */
export const DELIVERY = {
  items: [2, 8],
  vehicles: [
    [VehicleKind.Moped, 0.55],
    [VehicleKind.Bicycle, 0.25],
    [VehicleKind.Car, 0.2],
  ],
  /** Seconds staff need to check the code, find the bag and hand it over. */
  handover: [25, 60],
  /** Chance that something was left out, and the seconds spent finding and then bagging it. */
  missingItem: 0.3,
  fetch: 12,
  /** Seconds a courier waits before cancelling. */
  patience: [360, 720],
  /** Seconds between the order coming in and the courier arriving for it. */
  lead: [300, 900],
  /** With online order staff: seconds at each stop, and for each item picked there. */
  pickStop: 4,
  pickPerItem: 5,
  dropTote: 5,
  /** Seconds to bag an order and label it, and for each item. */
  packBag: 15,
  packPerItem: 4,
  /** Seconds to check the courier's code against a bag that is ready, and hand it over. */
  deskHandover: [12, 30],
  /** How often staff with nothing to do look again for an order. */
  lookEvery: 2,
} as const;

/** Tempers. Being kept waiting adds up until it reaches a customer's limit. */
export const ANGER = {
  /** Irritation at which somebody snaps. Drawn once per customer. */
  limit: [40, 900],
  perSecondQueuing: 0.5,
  perSecondStuck: 1,
  soldOut: 40,
  /** A self-checkout they cannot reach or fit into. */
  shutOut: 80,
  /** For each second stuck in traffic or waiting for a parking space. */
  perSecondInTraffic: 0.3,
  wronglySuspected: 250,
  /** Seconds that a row with a member of staff lasts. */
  row: [30, 100],
  /** Chance that the member of staff then has to walk away for a while, and for how long. */
  staffUpset: 0.2,
  coolOff: [120, 240],
} as const;

/**
 * How customers feel, from 0 (furious) to 100. Everybody arrives in their own mood, which falls as
 * irritation builds towards the point at which they snap. Illustrative figures.
 */
export const MOOD = {
  start: [55, 90],
  /** Lifts from a member of staff showing them the way, and from reaching a till quickly. */
  shownTheWay: 10,
  quickService: 8,
  quickWithin: 30,
  /** Anybody who leaves below this, loses their temper or is wrongly accused does not come back. */
  wontReturnBelow: 25,
  /** How much walking out hurts: after queuing or reaching the checkouts, and from the door. */
  walkedOut: 40,
  turnedRound: 15,
} as const;

/**
 * How shoppers decide about a queue. Like real shoppers, they judge it by what they can see: how
 * many people are ahead and how full their baskets are. Illustrative figures.
 */
export const QUEUE = {
  /**
   * What somebody will put up with is their patience, scaled by their mood (a grumpy shopper puts
   * up with less), plus a little for every item they have picked: walking away from a full trolley
   * means doing the shop again somewhere else.
   */
  moodScale: [0.6, 1.1],
  perItem: 6,
  investedMost: 300,
  /** Everybody misjudges the wait by their own factor in this range. */
  misjudge: [0.75, 1.35],
  /** Each person ahead makes it look this many seconds longer again: long lines look worse than they are. */
  perPersonAhead: 6,
  /** On reaching the checkouts they walk away rather than join if the wait looks longer than this share of what they will put up with. */
  balkAt: 0.75,
  /** Quick-trip shoppers glance at the checkouts from the door and turn round at this share. */
  doorGlance: 0.9,
  glanceFromDoor: [CustomerProfile.Lunch, CustomerProfile.Alcohol],
  /** Seconds between each look at how the queue is going. */
  lookEvery: 5,
  /** Once queuing they give up when they have waited longer than they will put up with, or when the wait so far plus what is left looks longer than this multiple of it. */
  hopeless: 1.4,
  /** Nobody gives up with this little left to wait. */
  nearFront: 45,
  /** They move to another queue if it looks at least this much quicker, at most this many times. */
  switchGain: 45,
  switchesMost: 2,
} as const;

/** Shopping left behind by somebody who walked out. Staff call these go-backs. */
export const GO_BACKS = {
  /** Seconds to pick up a basket or trolley, to put each item back, and to throw food away. */
  pickUp: 8,
  perItem: 3,
  binSeconds: 20,
  /**
   * Chilled and frozen food that has been out of the fridge cannot be sold, so all of it is thrown
   * away. Everything else goes back on the shelf.
   */
  binned: [Category.FoodToGo, Category.Dairy, Category.Chilled, Category.Frozen],
  /** If no guardian has picked it up after this long, a cashier closes their till to do it. */
  cashierAfter: 90,
  /**
   * Like real staff, whoever goes to fetch one gathers any others nearby into a cage, up to this many
   * items, and puts everything back in one round of the store.
   */
  gatherWithin: 8,
  cageItems: 120,
} as const;

/** Values the custom lost when somebody will not come back. Illustrative. */
export const RETURN_BUSINESS = {
  /** How many more visits a year a typical customer would have made. */
  visitsPerYear: 26,
} as const;

/** Cars and people in front of the store. Speeds in tiles per second. */
export const OUTSIDE = {
  /** How far ahead visits are planned, and how long before they are due cars come into view. */
  notice: 150,
  drive: 75,
  /** Seconds drivers wait for a parking space before giving up and going elsewhere. */
  spacePatience: [120, 420],
  roadSpeed: 9,
  laneSpeed: 5,
  policeSpeed: 13,
  parkingSpeed: 2,
  courierSpeed: [1.5, 2],
  /** Space left to the vehicle in front, and to somebody crossing. */
  gap: 1.3,
  yieldGap: 1.6,
  /** Seconds before a driver stops waiting for whatever is in front. Longer than any bus stop. */
  patience: 50,
  /** Seconds stuck behind the queue for fuel before pulling out to pass it. */
  overtakeAfter: 12,
  loading: [15, 35],
  /** Share of the customers who do not drive that use a taxi, and that go home by bus. */
  taxi: 0.1,
  busHome: 0.35,
  taxiStop: 12,
  /** Seconds between buses, when the first one stops, and how long they stand there. */
  busEvery: 420,
  firstBus: 200,
  busStop: [22, 38],
  /** Longest that a bus lets more people on, in seconds. The rest wait for the next one. */
  busLongest: 42,
  busPassengers: [5, 12],
  /** Seconds between people getting off and on a bus, and to get into or out of a taxi. */
  getOff: 1.5,
  getOn: 2,
  taxiDoor: 3,
  /** How many more of them avoid the walk home in the wet. */
  wetRides: 1.6,
  /** Seconds between cars that are only passing. */
  passers: [6, 20],
  parkedAllDay: 0.12,
  /** Chance of coming by car. People popping in for lunch mostly walk. */
  drives: {
    [CustomerProfile.Lunch]: 0.1,
    [CustomerProfile.Regular]: 0.7,
    [CustomerProfile.Bulk]: 1,
    [CustomerProfile.Alcohol]: 0.4,
  },
} as const;

/** What changes somebody's pace as they go round. */
export const PACE = {
  /** Share of their speed that a full trolley costs, and how many items fill one. */
  fullTrolley: 0.25,
  trolleyItems: 50,
  /** How much faster they get as they approach the end of their patience. */
  fedUp: 0.3,
  /** Others on or next to the same tile before it gets slow, and what each one costs. */
  crowd: 2,
  perPerson: 0.12,
  slowest: 0.45,
} as const;

/** How much people slow down near an obstruction, and within how many tiles. */
export const DISRUPTION = {
  restocking: { radius: 1.4, speed: 0.35 },
  incident: { radius: 3, speed: 0.4 },
  spill: { radius: 1.6, speed: 0.4 },
  /** A basket or trolley left on the floor. */
  goBack: { radius: 1.1, speed: 0.6 },
  /** Just inside the entrance, in rain or snow. */
  wetFloor: { radius: 4, speed: 0.65 },
} as const;

/** Baskets larger than this only use self-checkouts when there is no manned lane. */
export const SELF_CHECKOUT_ITEM_LIMIT = 25;

/** Every category, roughly in the order shoppers meet them. */
export const CATEGORIES: readonly Category[] = [
  Category.FoodToGo,
  Category.Produce,
  Category.Bakery,
  Category.Dairy,
  Category.Chilled,
  Category.Grocery,
  Category.Frozen,
  Category.Household,
  Category.ToiletRoll,
  Category.Snacks,
  Category.Alcohol,
];

const WEEKLY_SHOP = CATEGORIES.filter(
  (category) => category !== Category.Alcohol && category !== Category.FoodToGo,
);

export const PROFILES: Readonly<Record<CustomerProfile, ProfileSpec>> = {
  [CustomerProfile.Lunch]: {
    weight: 0.35,
    minItems: 1,
    maxItems: 4,
    alcoholChance: 0,
    categories: [Category.FoodToGo],
    patience: [180, 360],
    speed: [1.5, 2.2],
    dwellPerItem: [5, 14],
    selfCheckoutReluctance: 0,
  },
  [CustomerProfile.Regular]: {
    weight: 0.4,
    minItems: 6,
    maxItems: 20,
    alcoholChance: 0.15,
    categories: WEEKLY_SHOP,
    patience: [420, 720],
    speed: [1, 1.5],
    dwellPerItem: [8, 22],
    selfCheckoutReluctance: 15,
  },
  [CustomerProfile.Bulk]: {
    weight: 0.13,
    minItems: 28,
    maxItems: 60,
    alcoholChance: 0.35,
    categories: WEEKLY_SHOP,
    patience: [600, 1080],
    speed: [0.9, 1.3],
    dwellPerItem: [7, 15],
    selfCheckoutReluctance: 120,
  },
  [CustomerProfile.Alcohol]: {
    weight: 0.12,
    minItems: 1,
    maxItems: 6,
    alcoholChance: 1,
    categories: [Category.Snacks, Category.Frozen],
    patience: [300, 540],
    speed: [1.1, 1.6],
    dwellPerItem: [8, 25],
    selfCheckoutReluctance: 20,
  },
};

/**
 * How people get round, and how self-checkouts treat them. Shares and chances are illustrative
 * guesses: machines are built for somebody standing, with both hands free.
 */
export const MOBILITY: Readonly<Record<Mobility, MobilitySpec>> = {
  [Mobility.OnFoot]: {
    weight: 0.89,
    pace: 1,
    reluctance: 0,
    struggles: 0,
    givesUp: 0,
    selfScan: 1,
  },
  [Mobility.Wheelchair]: {
    weight: 0.025,
    pace: 0.75,
    reluctance: 90,
    struggles: 0.7,
    givesUp: 0.45,
    selfScan: 1.6,
  },
  [Mobility.PushedWheelchair]: {
    weight: 0.015,
    pace: 0.8,
    reluctance: 60,
    struggles: 0.4,
    givesUp: 0.5,
    selfScan: 1.3,
  },
  [Mobility.Pushchair]: {
    weight: 0.05,
    pace: 0.9,
    reluctance: 30,
    struggles: 0.35,
    givesUp: 0.35,
    selfScan: 1.4,
  },
  [Mobility.Scooter]: {
    weight: 0.02,
    pace: 0.85,
    reluctance: 120,
    struggles: 0.85,
    givesUp: 0.6,
    selfScan: 1.7,
  },
};

function item(id: string, name: string, category: Category, price: number): CatalogItem {
  return { id, name, category, price, ageRestricted: category === Category.Alcohol };
}

function lunchItem(id: string, name: string, elsewhere: Category, price: number): CatalogItem {
  return { ...item(id, name, Category.FoodToGo, price), elsewhere };
}

/** What happens on top of the time of year. */
export const EVENTS: Readonly<Record<StoreEvent, Effects>> = {
  [StoreEvent.None]: {},
  // Offices are empty, so few come for lunch. Everybody else stocks up.
  // People save what fuel they have and walk or take the bus instead.
  [StoreEvent.PetrolCrisis]: {
    driving: 0.8,
    tolerance: 0.85,
  },
  [StoreEvent.PanicBuying]: {
    arrivals: 1.3,
    basketSize: 1.2,
    deliveries: 1.6,
    alcohol: 1.2,
    errors: 1.2,
    tolerance: 0.65,
    hurry: 1.1,
    lorryGap: 1.3,
    profiles: { [CustomerProfile.Lunch]: 0.4, [CustomerProfile.Bulk]: 1.6 },
    demand: { [Category.Grocery]: 2, [Category.Household]: 1.5, [Category.Frozen]: 1.3 },
  },
};

/**
 * The petrol station on the road in front of the car park. Prices, margins and rates are illustrative,
 * loosely based on a UK supermarket forecourt in 2021.
 */
export const FUEL = {
  pricePerLitre: 1.36,
  /** Supermarkets make very little on fuel. */
  marginPerLitre: 0.05,
  /** Underground tanks, and how full they are when the store opens. */
  tankLitres: 45_000,
  openingFill: 0.6,
  /** Ordinary drivers stopping for fuel, per hour. */
  driversPerHour: 40,
  litres: [20, 55],
  /** Litres a nozzle delivers each second. */
  flow: 0.65,
  /** Share who pay at the pump; the rest walk to the kiosk. */
  payAtPump: 0.35,
  payAtPumpSeconds: [12, 20],
  kioskSeconds: [18, 40],
  /** Seconds to get out of the car and back in. */
  doorSeconds: 6,
  /** Drivers waiting on the road give up after this long, in seconds. */
  patience: [240, 900],
  /** A tanker is ordered below this share, and takes this long to come. */
  reorderBelow: 0.3,
  tankerDelay: [600, 1200],
  /** Litres a tanker brings, and how fast it unloads them. */
  tankerLitres: 36_000,
  unloadPerSecond: 30,
  /** Most a driver may spend when there is a limit. */
  limitPounds: 30,
} as const;

/** What changes during a petrol crisis: more drivers, who join the queue because it is there. */
export const FUEL_CRISIS = {
  /** Ordinary demand is multiplied by this, and grows by `perQueued` for every car already waiting. */
  demand: 4.5,
  perQueued: 0.03,
  most: 2,
  /** Drivers who do not need fuel only top up. */
  litres: [12, 45],
  /** Drivers wait longer, because they think there will be none tomorrow. */
  patience: [600, 1800],
  /** Tanks start lower, and tankers take far longer to come. */
  openingFill: 0.08,
  tankerDelay: [1800, 4800],
} as const;

/** Hoarding. The emptier the shelves look, the more people join in, which empties them faster. */
export const PANIC = {
  /** What people hoard, and the most that one of them grabs on top of what they came for. */
  hoarded: { [Category.ToiletRoll]: 8, [Category.Grocery]: 6 } as Partial<Record<Category, number>>,
  /** Chance of going for toilet roll without needing any: with full shelves, and with empty ones. */
  joinIn: [0.3, 0.85],
  /** Most of each hoarded product that a customer may have when there is a limit. */
  limit: 2,
  /**
   * Suppliers cannot keep up, so the stockroom has only this much of a line at opening and each
   * lorry brings only this much more. However many staff fill shelves, they run out.
   */
  shortSupply: { [Category.ToiletRoll]: 60 } as Partial<Record<Category, number>>,
} as const;

export const CATALOG: readonly CatalogItem[] = [
  lunchItem('club-sandwich', 'Chicken club sandwich', Category.Chilled, 3.4),
  lunchItem('wrap', 'Falafel wrap', Category.Chilled, 3.25),
  lunchItem('sushi', 'Sushi box', Category.Chilled, 4.5),
  lunchItem('sausage-roll', 'Sausage roll', Category.Bakery, 1.35),
  lunchItem('cookie', 'Chocolate cookie', Category.Bakery, 1.1),
  lunchItem('fruit-pot', 'Fruit pot', Category.Produce, 1.75),
  lunchItem('cola', 'Cola, 500 ml', Category.Snacks, 1.85),
  lunchItem('still-water', 'Still water, 500 ml', Category.Snacks, 0.95),
  lunchItem('grab-crisps', 'Crisps, grab bag', Category.Snacks, 1.25),
  item('bananas', 'Bananas', Category.Produce, 0.95),
  item('apples', 'Apples, 6 pack', Category.Produce, 1.9),
  item('salad', 'Mixed salad', Category.Produce, 1.25),
  item('potatoes', 'Potatoes, 2 kg', Category.Produce, 1.75),
  item('loaf', 'Wholemeal loaf', Category.Bakery, 1.4),
  item('croissants', 'Croissants, 4 pack', Category.Bakery, 1.85),
  item('baguette', 'Baguette', Category.Bakery, 0.95),
  item('milk', 'Semi-skimmed milk', Category.Dairy, 1.65),
  item('cheddar', 'Mature cheddar', Category.Dairy, 3.5),
  item('yoghurt', 'Greek yoghurt', Category.Dairy, 2.1),
  item('eggs', 'Free-range eggs', Category.Dairy, 2.9),
  item('sandwich', 'Chicken sandwich', Category.Chilled, 3.25),
  item('chicken', 'Chicken breasts', Category.Chilled, 6.2),
  item('soup', 'Fresh tomato soup', Category.Chilled, 2.5),
  item('pasta', 'Penne pasta', Category.Grocery, 0.95),
  item('rice', 'Basmati rice', Category.Grocery, 2.6),
  item('beans', 'Baked beans', Category.Grocery, 1.1),
  item('coffee', 'Ground coffee', Category.Grocery, 4.25),
  item('peas', 'Garden peas', Category.Frozen, 1.7),
  item('pizza', 'Margherita pizza', Category.Frozen, 2.75),
  item('icecream', 'Vanilla ice cream', Category.Frozen, 3.4),
  item('detergent', 'Laundry liquid', Category.Household, 6.5),
  item('bleach', 'Thick bleach', Category.Household, 1.3),
  item('tissues', 'Toilet roll, 9 pack', Category.ToiletRoll, 5.25),
  item('crisps', 'Crisps, 6 pack', Category.Snacks, 1.95),
  item('chocolate', 'Milk chocolate', Category.Snacks, 1.6),
  item('water', 'Sparkling water', Category.Snacks, 0.85),
  item('lager', 'Lager, 4 pack', Category.Alcohol, 5.5),
  item('wine', 'Red wine', Category.Alcohol, 8.25),
  item('gin', 'London dry gin', Category.Alcohol, 18),
];
