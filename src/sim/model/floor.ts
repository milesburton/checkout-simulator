import type { CheckoutKind } from './checkouts';
import type { Point } from './geometry';

/** The shop floor: tiles, departments, products and checkout positions. */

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
  /** Cost price (what the store pays the supplier) in pounds. */
  cost: number;
  ageRestricted: boolean;
  /** For lunch items: where to find them in a store without a food-to-go area. */
  elsewhere?: Category;
  /** Promotional discount applied at the shelf, as a fraction of the retail price (0 = no offer). */
  offer?: number;
  /** Share of the discount funded by the supplier rather than the store. */
  supplierFunded?: number;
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
