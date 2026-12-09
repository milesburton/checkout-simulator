import { Category, VehicleKind } from '../sim/types';
import type { CatalogItem } from '../sim/types';

/** Stock on the shelves and in the stockroom, deliveries, app orders and the product catalogue. */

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

function item(id: string, name: string, category: Category, price: number): CatalogItem {
  return { id, name, category, price, ageRestricted: category === Category.Alcohol };
}

function lunchItem(id: string, name: string, elsewhere: Category, price: number): CatalogItem {
  return { ...item(id, name, Category.FoodToGo, price), elsewhere };
}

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
