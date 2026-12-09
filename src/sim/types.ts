/** Shared interfaces and enums. No runtime logic beyond the enums themselves. */

export interface Point {
  x: number;
  y: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** The camera looks at a world-pixel position, which is drawn at the viewport centre. */
export interface Camera extends Point {
  zoom: number;
}

export enum TileType {
  Floor = 'floor',
  Aisle = 'aisle',
  Shelf = 'shelf',
  SelfCheckout = 'self-checkout',
  MannedCheckout = 'manned-checkout',
  Entrance = 'entrance',
  Exit = 'exit',
  GuardianPost = 'guardian-post',
  Wall = 'wall',
  /** Low railing around the checkouts. */
  Barrier = 'barrier',
  /** Customer service desk, filling space that self-checkouts free up. */
  Kiosk = 'kiosk',
  /** Barrier that opens when a receipt is scanned. */
  ReceiptGate = 'receipt-gate',
  StockRack = 'stock-rack',
  Table = 'table',
  Seat = 'seat',
  ServingCounter = 'serving-counter',
  /** Counter where couriers pick up delivery orders. */
  CollectionPoint = 'collection-point',
  /** Opening in the stockroom wall that lorries back up to. */
  DockDoor = 'dock-door',
  /** Walk-in freezer behind the scenes. */
  ColdStore = 'cold-store',
}

export enum Category {
  FoodToGo = 'Food to go',
  Produce = 'Produce',
  Bakery = 'Bakery',
  Dairy = 'Dairy',
  Chilled = 'Chilled',
  Grocery = 'Grocery',
  Frozen = 'Frozen',
  Household = 'Household',
  ToiletRoll = 'Toilet roll',
  Snacks = 'Snacks',
  Alcohol = 'Alcohol',
}

export interface CatalogItem {
  id: string;
  name: string;
  category: Category;
  /** Retail price in pounds. */
  price: number;
  ageRestricted: boolean;
  /** For lunch items: where to find them in a store without a food-to-go area. */
  elsewhere?: Category;
}

export enum CustomerProfile {
  Lunch = 'Lunch',
  Regular = 'Regular',
  Bulk = 'Bulk',
  Alcohol = 'Alcohol',
}

/** How somebody gets round the store. Independent of what they came to buy. */
export enum Mobility {
  OnFoot = 'On foot',
  Wheelchair = 'Wheelchair',
  /** In a wheelchair, pushed by somebody walking behind. */
  PushedWheelchair = 'Pushed in a wheelchair',
  /** A parent pushing a baby or toddler. */
  Pushchair = 'Pushchair',
  Scooter = 'Mobility scooter',
}

export interface MobilitySpec {
  /** Relative share of arrivals. */
  weight: number;
  /** Walking speed as a share of what they would manage on foot. */
  pace: number;
  /** Extra seconds of waiting they would accept to avoid a self-checkout. */
  reluctance: number;
  /** Chance that a self-checkout defeats them: too high, too narrow, or no room for the buggy. */
  struggles: number;
  /** Of those, the share who go to a till rather than wait for staff, when a till is open. */
  givesUp: number;
  /** How much longer each item takes at a self-checkout, once they get going. */
  selfScan: number;
}

export interface ProfileSpec {
  /** Relative share of arrivals. */
  weight: number;
  minItems: number;
  maxItems: number;
  /** Chance that the basket contains at least one age-restricted item. */
  alcoholChance: number;
  /** Categories this profile shops from (alcohol is handled separately). */
  categories: readonly Category[];
  /** Seconds in a queue before giving up and leaving without buying. */
  patience: readonly [number, number];
  /** Walking speed in an empty aisle, in tiles (about metres) per second. */
  speed: readonly [number, number];
  /** Seconds spent choosing each item. */
  dwellPerItem: readonly [number, number];
  /** Extra seconds of waiting this profile would accept to avoid a self-checkout. */
  selfCheckoutReluctance: number;
}

export enum CustomerState {
  WalkingToShelf = 'Walking to shelf',
  Browsing = 'Browsing',
  WalkingToCheckout = 'Heading to checkouts',
  Queuing = 'Queuing',
  Scanning = 'Scanning',
  AwaitingHelp = 'Waiting for help',
  Paying = 'Paying',
  AtGate = 'Scanning receipt to get out',
  Leaving = 'Leaving',
  Gone = 'Gone',
}

/** Why somebody left without paying for their shopping. */
export enum WalkOut {
  /** Took one look at the queues and walked away. */
  Balked = 'balked',
  /** Gave up after queuing for a while. */
  Reneged = 'reneged',
  /** Saw the queues from the door and never started shopping. */
  TurnedRound = 'turned round',
  /** Frightened off by the police. */
  Fright = 'fright',
}

export enum CheckoutKind {
  Self = 'self',
  Manned = 'manned',
}

/** Where everything belonging to one checkout is, in tile coordinates. */
export interface LaneSpot {
  kind: CheckoutKind;
  /** The till or the self-service machine. */
  machine: Point;
  /** Where the customer being served stands. */
  stand: Point;
  /** Where a guardian stands to help. */
  assist: Point;
  /** Steps from the head of the queue to `stand`. */
  approach: Point[];
  /** Manned lanes: where the cashier works, and the walkable tile they leave by. */
  till?: Point;
  staffDoor?: Point;
  /** Waiting positions, nearest first. Self-checkouts all share the same array. */
  queue: Point[];
}

export enum CheckoutPhase {
  Idle = 'idle',
  Scanning = 'scanning',
  Help = 'help',
  Paying = 'paying',
}

export enum ScanOutcome {
  Ok = 'ok',
  /** Bagging-area error: the lane locks until somebody clears it. */
  MisBag = 'mis-bag',
  /** Item not scanned, but the machine noticed. The lane locks; the item is then paid for. */
  ForgottenCaught = 'forgotten-scan-caught',
  /** Item not scanned and nobody noticed. This is shrinkage. */
  ForgottenMissed = 'forgotten-scan-missed',
}

export enum HelpReason {
  MisBag = 'mis-bag',
  ForgottenScan = 'forgotten scan',
  AgeCheck = 'age check',
  /** Somebody thinks they have not paid for everything. Needs security as well. */
  Suspicion = 'suspected theft',
  /** The scanner, screen or bagging area is out of reach from a wheelchair or a scooter. */
  Reach = 'out of reach',
}

/** What guardians do when nobody has called for them. */
export enum GuardianJob {
  Walking = 'Checking on people',
  Cleaning = 'Cleaning a self-checkout',
  Helping = 'Helping somebody find something',
  Tidying = 'Tidying a shelf',
}

export enum GuardianState {
  Patrolling = 'Patrolling',
  Responding = 'Responding',
  Assisting = 'Assisting',
  Restocking = 'Restocking',
  HandingOver = 'Sorting out a delivery order',
  CoolingOff = 'Taking a few minutes after a row',
}

export enum VehicleKind {
  Car = 'Car',
  Moped = 'Moped',
  Bicycle = 'Bicycle',
  Taxi = 'Taxi',
  Bus = 'Bus',
  Lorry = 'Lorry',
  Police = 'Police car',
  /** Fuel for the petrol station. */
  Tanker = 'Tanker',
}

export enum WarehouseState {
  Idle = 'Between jobs',
  Unloading = 'Fetching a pallet from the lorry',
  PuttingAway = 'Putting stock away',
  Reloading = 'Taking empties back to the lorry',
  Mopping = 'Mopping up a spill',
  Cleaning = 'Cleaning',
  MakingUpCage = 'Making up a cage for the shop floor',
  ClearingUp = 'Clearing up shopping left behind',
  Restocking = 'Filling shelves on the shop floor',
}

export enum PalletLoad {
  None,
  Full,
  Frozen,
  Empties,
}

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

export enum CourierState {
  Arriving = 'Heading for the collection point',
  Waiting = 'Waiting for an order',
  Leaving = 'Leaving',
  Gone = 'Gone',
}

export enum CashierState {
  OnTill = 'Serving',
  /** Finishing the queue before leaving the till. */
  Closing = 'Closing the lane',
  Restocking = 'Restocking',
  GoingOnBreak = 'Going on a break',
  OnBreak = 'On a break',
  Returning = 'Returning to the till',
}

export enum SecurityState {
  Patrolling = 'Patrolling',
  Pursuing = 'Heading off a thief',
  Detaining = 'Holding a thief for the police',
  Attending = 'Dealing with a suspect',
}

export enum PoliceState {
  OnTheWay = 'On the way',
  Entering = 'Attending a theft',
  Questioning = 'Taking a statement',
  Leaving = 'Taking a thief away',
  Gone = 'Gone',
}

export enum ThiefKind {
  Shoplifter = 'Shoplifter',
  TrolleyDash = 'Trolley dash',
}

export enum ThiefState {
  Walking = 'Walking',
  Taking = 'Taking stock',
  Escaping = 'Making for the door',
  Detained = 'Caught',
  Held = 'Waiting for the police',
  Questioned = 'Being questioned',
  InCustody = 'Arrested',
  Gone = 'Gone',
}

export interface SimConfig {
  customersPerMinute: number;
  /** Share of checkout positions that are self-service, 0 to 1. */
  selfCheckoutRatio: number;
  guardians: number;
  /** Shop-floor staff who only fill shelves and clear up, the same whoever is on the tills. */
  shelfFillers: number;
  /** Staff who pick app orders and mind the collection desk. With none, guardians hand orders over. */
  orderStaff: number;
  /** Sandwiches, drinks and snacks in one place by the door, instead of spread round the store. */
  foodToGo: boolean;
  /** Whether self-checkout customers must scan a receipt to get out. */
  receiptGate: boolean;
  securityGuards: number;
  /** Delivery-app orders collected by couriers. */
  deliveriesPerHour: number;
  /** Lorries bringing stock to the stockroom. */
  lorriesPerHour: number;
  /** At the start of the run, or all the way through if it does not change. */
  weather: Weather;
  changeableWeather: boolean;
  season: Season;
  event: StoreEvent;
  /** Whether hoarded products are rationed. */
  purchaseLimit: boolean;
  /** Whether each driver may only buy so much fuel. */
  fuelLimit: boolean;
  /** Opening and closing time, in hours since midnight. */
  opensAt: number;
  closesAt: number;
  /** The same seed always produces the same arrivals and baskets. */
  seed: number;
}

export interface CustomerMetrics {
  id: number;
  profile: CustomerProfile;
  grossRevenue: number;
  /** Cashier time spent serving this customer. Excludes idle time. */
  laborCost: number;
  /** Guardian time spent helping this customer. Excludes patrol time. */
  guardianCost: number;
  /** True if at least one item left the store unpaid. */
  shrinkage: boolean;
  /** Cost price of the unpaid items. */
  shrinkageCost: number;
  queueSeconds: number;
  timeInStore: number;
  servedBy: CheckoutKind | null;
  abandoned: boolean;
  /** How they felt on the way out, 0 to 100. */
  mood: number;
  /** Whether this visit put them off coming back. */
  wontReturn: boolean;
  /** Retail value of everything they meant to buy. */
  basketValue: number;
  walkedOut: WalkOut | null;
  /** Times they moved to a quicker queue. */
  switches: number;
}

export interface LaneStats {
  lanes: number;
  served: number;
  avgQueueSeconds: number;
  /** Fraction of elapsed lane time with a customer at the lane, 0 to 1. */
  utilisation: number;
}

export interface StaffStats {
  onTills: number;
  restocking: number;
  onBreak: number;
}

export interface SecurityStats {
  thieves: number;
  caught: number;
  escaped: number;
  /** Cost price of what escaped thieves took. Included in totalShrinkage. */
  stolen: number;
  /** Self-checkout customers stopped on suspicion, and how many of them had done nothing wrong. */
  suspects: number;
  wronglySuspected: number;
  /** Times the police have come and taken somebody away. */
  policeVisits: number;
  /** Self-checkout customers whom the police came to question. */
  policeAtCheckout: number;
  /** Shoppers who saw the police and walked out, or bought less than they meant to. */
  scaredOff: number;
  cutShort: number;
  /** Retail value of what those two groups did not buy. */
  lostToAlarm: number;
}

export interface TrafficStats {
  /** Drivers who have parked, and the average seconds they were held up on the way. */
  parked: number;
  avgDelaySeconds: number;
  /** Drivers waiting for a space now, and those who gave up. */
  waiting: number;
  turnedAway: number;
  /** People who have gone home by bus and by taxi. */
  tookBus: number;
  tookTaxi: number;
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

/** Hourly pay so far, by kind of work. Adds up to totalLaborCost. */
export interface WageStats {
  tills: number;
  shopFloor: number;
  guardians: number;
  security: number;
  warehouse: number;
  /** Picking app orders and minding the collection desk. */
  orders: number;
  /** The cashier in the petrol station kiosk. */
  forecourt: number;
}

/** Where the trading day has got to. */
export interface DayStats {
  /** Seconds since midnight. */
  timeOfDay: number;
  /** Before opening, open, closing soon, or shut with the last customers leaving. */
  phase: DayPhase;
  /** Most people waiting outside for the doors to open. */
  queuedAtOpening: number;
  /** Turned up after the doors had shut. */
  lockedOut: number;
  /** Retail value of shopping that people still in the aisles at closing did not get round to. */
  cutShortAtClosing: number;
}

export enum DayPhase {
  BeforeOpening = 'Not open yet',
  Open = 'Open',
  ClosingSoon = 'Closing soon',
  Closed = 'Closed',
}

/** People who walked out, the shopping they left behind, and the custom lost for good. */
export interface WalkOutStats {
  /** Looked at the queues at the checkouts and walked away. */
  balked: number;
  /** Gave up part way through queuing. */
  reneged: number;
  /** Saw the queues from the door and left without shopping. */
  turnedRound: number;
  /** Moves to a quicker queue. */
  switched: number;
  /** Retail value of what people who walked out meant to buy: left behind, or never picked up. */
  value: number;
  /** Baskets and trolleys left behind, and how many are still on the floor. */
  goBacks: number;
  onFloor: number;
  itemsReturned: number;
  itemsBinned: number;
  /** What the binned food cost the store. Included in net profit. */
  binnedCost: number;
  /** Staff seconds spent clearing up. */
  staffSeconds: number;
  /** A year of spending by the customers who will not come back. */
  futureSpendLost: number;
}

export interface MoodStats {
  /** Average mood of everybody in the store now, 0 to 100, or null when it is empty. */
  inStore: number | null;
  /** Average mood on the way out, over everybody who has left. */
  leaving: number | null;
  /** People who have left and will not come back. */
  wontReturn: number;
}

/** Customers who use a wheelchair, a scooter or a pushchair. */
export interface AccessStats {
  customers: number;
  /** Left a self-checkout they could not use, for a till. */
  gaveUp: number;
  /** Needed staff to get through a self-checkout at all. */
  helped: number;
}

export interface FuelStats {
  /** Drivers who have filled up, and the litres and money that brought in. */
  served: number;
  litres: number;
  sales: number;
  /** Fuel margin less the kiosk cashier's pay. Included in net profit. */
  profit: number;
  /** Cars queuing on the road and in the forecourt now, including any still out of sight. */
  queue: number;
  /** Drivers who gave up on the queue, or were sent away because the tanks were dry. */
  turnedAway: number;
  /** Share of the underground tanks that is full, 0 to 1. */
  tankFill: number;
  dry: boolean;
  /** Whether a tanker is on its way or unloading. */
  tankerDue: boolean;
}

export interface DeliveryStats {
  /** Couriers who have turned up, and what became of them. */
  couriers: number;
  collected: number;
  cancelled: number;
  waiting: number;
  /** Seconds, over couriers who have left. */
  avgWaitSeconds: number;
  /** Retail value of collected orders. Included in totalRevenue. */
  revenue: number;
  /** Orders still to pick, being picked or packed, and bagged and waiting at the desk. */
  inProgress: number;
  ready: number;
  /** Items left off orders because they had sold out. */
  itemsMissing: number;
  /** Seconds from an order coming in to its bag being ready, over orders that got that far. */
  avgReadySeconds: number;
}

export interface TemperStats {
  /** Customers who had a row with a member of staff. */
  rows: number;
  /** Customers who gave up queuing in a temper. */
  stormedOut: number;
  /** Times a member of staff had to walk away after a row. */
  staffUpset: number;
}

export interface StoreStats {
  clockSeconds: number;
  finished: boolean;
  totalCustomers: number;
  customersInStore: number;
  customersServed: number;
  customersAbandoned: number;
  customersQueuing: number;
  /** Seconds, over customers who have left. */
  avgTimeInStore: number;
  /** Seconds, over customers who have left, including those who gave up. */
  avgQueueSeconds: number;
  totalRevenue: number;
  /** Cashiers, guardians and security, for every staffed second including idle time. */
  totalLaborCost: number;
  totalGuardianCost: number;
  totalSecurityCost: number;
  totalWarehouseCost: number;
  totalEquipmentCost: number;
  /** What delivery apps keep of their orders. */
  totalCommission: number;
  /** Cost price of goods that left unpaid. */
  totalShrinkage: number;
  netProfit: number;
  interventions: number;
  /** Share of shelf space that is stocked, 0 to 1. */
  shelfFill: number;
  /** Share of the stockroom racks and of the walk-in freezer that is full, 0 to 1. */
  stockroomFill: number;
  freezerFill: number;
  spills: number;
  spillsMopped: number;
  /** Lorries that have been unloaded and left. */
  lorriesUnloaded: number;
  /** Retail value of items customers wanted but could not find. */
  missedSales: number;
  staff: StaffStats;
  wages: WageStats;
  traffic: TrafficStats;
  /** Share of the toilet roll shelves that is stocked, 0 to 1. */
  toiletRollFill: number;
  security: SecurityStats;
  deliveries: DeliveryStats;
  tempers: TemperStats;
  access: AccessStats;
  fuel: FuelStats;
  mood: MoodStats;
  walkOuts: WalkOutStats;
  day: DayStats;
  lanes: Record<CheckoutKind, LaneStats>;
}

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
