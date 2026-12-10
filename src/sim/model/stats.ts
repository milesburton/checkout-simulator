import type { CheckoutKind } from './checkouts';
import type { DayPhase } from './conditions';
import type { IncidentStats } from './incidents';

/** The figures the store reports. */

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

/** People taken ill, and the ambulances called for them. */
export interface MedicalStats {
  customersIll: number;
  staffIll: number;
  /** Ambulances called, and the average seconds from the call until the crew walked in. */
  ambulanceCalls: number;
  avgResponseSeconds: number;
  /** Seconds that guardians spent giving first aid, getting there included. */
  firstAidSeconds: number;
}

export interface TrafficStats {
  /** Drivers who have parked, and the average seconds they were held up on the way. */
  parked: number;
  avgDelaySeconds: number;
  /** Drivers waiting for a space now, and those who gave up after waiting. */
  waiting: number;
  turnedAway: number;
  /** Drivers who saw the 'Car park full' sign and drove on past. Lost customers too. */
  drovePast: number;
  /** Average seconds from reaching the turning to being parked, including any wait for a space. */
  avgParkingSeconds: number;
  /** Cars waiting on the public road to turn off it, for a space or for fuel: now, and the most. */
  roadQueue: number;
  longestRoadQueue: number;
  /** Whether the sign at the turning says the car park is full. */
  full: boolean;
  /** People who have gone home by bus and by taxi. */
  tookBus: number;
  tookTaxi: number;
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
  /** Traffic marshals in the car park, at the shop-floor rate. */
  marshals: number;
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
  /** Cars queuing on the forecourt now, and any on their way to it, including some out of sight. */
  queue: number;
  /** Drivers who gave up on getting here, or were sent away because the tanks were dry. */
  turnedAway: number;
  /** Drivers who found the way in coned off because the forecourt was full, and carried on past. */
  closedOut: number;
  /** Whether the way in is coned off now. */
  closed: boolean;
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
  /** Goods cost of everything sold (excludes shrinkage). */
  totalGoodsCost: number;
  /** Total promotional discount given to customers. */
  totalPromoDiscount: number;
  /** Share of that discount reimbursed by suppliers. */
  totalPromoSupplierFunded: number;
  /** Fixed overheads accrued so far: other staff, rent, energy, distribution. */
  totalOverheads: number;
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
  medical: MedicalStats;
  deliveries: DeliveryStats;
  tempers: TemperStats;
  access: AccessStats;
  fuel: FuelStats;
  mood: MoodStats;
  walkOuts: WalkOutStats;
  day: DayStats;
  incidents: IncidentStats;
  lanes: Record<CheckoutKind, LaneStats>;
}
