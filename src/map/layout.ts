import { MAP_HEIGHT, MAP_WIDTH, SHOP_WIDTH } from '../data';
import { Category } from '../sim/types';
import type { Point } from '../sim/types';

export const LEFT: Point = { x: -1, y: 0 };
export const RIGHT: Point = { x: 1, y: 0 };
export const DOWN: Point = { x: 0, y: 1 };

/** Fixed positions in the store layout, in tile coordinates. */
export const LAYOUT = {
  entrance: { x: 4, y: MAP_HEIGHT - 1 },
  exit: { x: 22, y: MAP_HEIGHT - 1 },
  /** Aisle shelving, with a gap halfway so shoppers can cut through. */
  shelfRows: [4, 5, 6, 7, 8, 10, 11, 12, 13, 14],
  /** Back-to-back shelving units: left edge, then what the left and right faces sell. */
  units: [
    { x: 11, left: Category.Bakery, right: Category.Grocery },
    { x: 15, left: Category.Grocery, right: Category.Grocery },
    { x: 19, left: Category.Grocery, right: Category.Snacks },
    { x: 23, left: Category.Snacks, right: Category.ToiletRoll },
    { x: 27, left: Category.Household, right: Category.Frozen },
    { x: 31, left: Category.Frozen, right: Category.Frozen },
    { x: 35, left: Category.Frozen, right: Category.Alcohol },
    { x: 39, left: Category.Alcohol, right: Category.Chilled },
  ],
  /** Cabinets along the back wall, as inclusive x ranges. */
  backWall: [
    { category: Category.Bakery, from: 10, to: 18 },
    { category: Category.Dairy, from: 20, to: 31 },
    { category: Category.Chilled, from: 33, to: 43 },
  ],
  /** Top-left corners of the 2 by 2 produce tables. */
  produceTables: [3, 6].flatMap((y) => [
    { x: 3, y },
    { x: 6, y },
  ]),
  /** Produce racks on the left wall. */
  produceRows: [3, 4, 5, 6, 7],
  /** Between the door and the self-checkouts: a wall of fridges and an island. */
  foodToGo: { wallFrom: 10, wallTo: 21, islandX: 5, islandFrom: 11, islandTo: 15 },
  /** Counter for delivery orders, just inside the door. Staff stand behind it, by the wall. */
  collection: {
    counter: { x: 2, from: 23, to: 25 },
    staff: [24, 23, 25].map((y) => ({ x: 1, y })),
    /** The first three are at the counter, level with the staff positions. */
    couriers: [
      ...[24, 23, 25].map((y) => ({ x: 3, y })),
      ...[26, 27, 28, 29].map((y) => ({ x: 2, y })),
    ],
  },
  /** By the front wall between the doors, where security keeps thieves until the police come. */
  holding: [17, 14, 11, 8].map((x) => ({ x, y: MAP_HEIGHT - 2 })),
  /** Customers pick a lane once they reach this row. */
  stagingY: 17,
  /** Manned queues grow upwards from just above the checkouts. */
  queueSlots: 5,
  /** Behind the right-hand wall of the shop: stockroom at the back, staff restaurant at the front. */
  backRooms: {
    wallX: SHOP_WIDTH - 1,
    dividerY: 18,
    stockroomDoor: 16,
    restaurantDoor: 27,
    freezer: 2,
    racks: [6, 10],
    /** Where cages are filled, for everyday goods and for frozen ones. */
    loading: { x: SHOP_WIDTH + 1, y: 14 },
    frozenLoading: { x: SHOP_WIDTH + 3, y: 4 },
    /** Opening that lorries back up to. */
    dock: { x: MAP_WIDTH - 1, from: 13, to: 15 },
    warehouseStaff: [
      { x: SHOP_WIDTH + 5, y: 15 },
      { x: SHOP_WIDTH + 7, y: 16 },
    ],
    tables: [22, 25, 29].flatMap((y) => [
      { x: 48, y },
      { x: 52, y },
    ]),
  },
  /** Middle of the three tiles that a manned checkout is long. */
  checkoutY: 24,
  /** First column inside the self-checkout pen. */
  penX: 8,
  /** Left edge of the manned lanes when there are no self-checkouts. */
  firstCheckoutX: 11,
} as const;
