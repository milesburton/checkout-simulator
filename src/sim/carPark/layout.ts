import { MAP_HEIGHT, MAP_WIDTH } from '../../data';
import { LAYOUT } from '../../tileMap';
import { VehicleKind } from '../types';
import type { Point } from '../types';
import type { Rng } from '../../utils';

/**
 * Where everything is outside the store: the car park, the road, the doors and the routes between them.
 * Positions are in tiles, with whole numbers at tile corners.
 */

export const LEFT = -14;
export const RIGHT = MAP_WIDTH + 10;

export const CAR_PARK = {
  left: LEFT,
  right: RIGHT,
  top: MAP_HEIGHT,
  bottom: MAP_HEIGHT + 41,
  pavement: 3,
  /** Top edge of each lane between the bays. Traffic runs one way, left to right. */
  lanes: [MAP_HEIGHT + 3, MAP_HEIGHT + 19, MAP_HEIGHT + 35],
  laneWidth: 6,
  /** Top edge of each row of bays, and which lane it is reached from. */
  rows: [
    { top: MAP_HEIGHT + 9, lane: 0 },
    { top: MAP_HEIGHT + 14, lane: 1 },
    { top: MAP_HEIGHT + 25, lane: 1 },
    { top: MAP_HEIGHT + 30, lane: 2 },
  ],
  firstBayX: LEFT + 5.5,
  bayWidth: 2.6,
  bayDepth: 5,
  baysPerRow: Math.floor((RIGHT - LEFT - 11) / 2.6),
  /** Columns of bays given up for footpaths to the entrance and the exit. */
  walkways: { entrance: 5, exit: 12 },
  /** Columns of bays given up for returning trolleys. */
  trolleyReturns: [8, 17],
  /** Columns of wider-marked accessible bays in the row nearest the store. */
  accessible: [4, 6, 11, 13],
  /** Two-wheelers park along the kerb between the two crossings. */
  courierBays: { x: 9, y: MAP_HEIGHT + 3, width: 1.1, depth: 1.8, count: 8 },
  /** Taxis stop in the first lane, between the crossings, with everybody else stuck behind them. */
  taxiRank: { x: 20, y: MAP_HEIGHT + 5.4 },
  /** Where a police car pulls up, against the kerb just past the exit. */
  policeStop: { x: 30, y: MAP_HEIGHT + 4.1 },
  /** Where an ambulance pulls up, against the kerb beside the entrance and clear of its crossing. */
  ambulanceStop: { x: 0.6, y: MAP_HEIGHT + 4.1 },
  /**
   * Beside the way in, where drivers wait for a space off the road: the first at `head`, the next
   * behind them.
   */
  waitInside: { x: LEFT + 0.75, head: MAP_HEIGHT + 36.2 },
  /** The 'Car park full' sign, on the verge before the bus stop, where drivers can still go on past. */
  fullSign: { x: LEFT - 18.5, y: MAP_HEIGHT + 43.4 },
  /** Where traffic marshals stand: at the turning, and in the way in beside the lanes. */
  marshalPosts: [
    { x: LEFT - 1.2, y: MAP_HEIGHT + 43.4 },
    { x: LEFT + 0.5, y: MAP_HEIGHT + 28.5 },
  ],
  /** Before the turning into the car park, so a bus holds up whoever wants to turn in. */
  busStop: { x: -27, y: MAP_HEIGHT + 45.8 },
  /** Just ahead of where the bus stops, so that its front door opens beside the queue. */
  busShelter: { x: -24, y: MAP_HEIGHT + 40.9 },
  /** Yard beside the stockroom, and the road that leads to it. */
  yard: { left: MAP_WIDTH, right: MAP_WIDTH + 21, top: 9, bottom: 20 },
  serviceRoad: { left: MAP_WIDTH + 13, right: MAP_WIDTH + 19 },
  /** The public road in front of everything. */
  road: { top: MAP_HEIGHT + 44, bottom: MAP_HEIGHT + 51 },
  /**
   * The petrol station, before the turning into the car park, so its queue holds up everybody
   * coming to the store. Cars drive in on the left and out on the right.
   */
  forecourt: {
    left: -69,
    right: -37,
    top: MAP_HEIGHT + 21,
    entryX: -60,
    exitX: -40,
    /** Drivers queue in a line beside the kiosk, off the road, the first at `waitHead`. */
    waitX: -65.5,
    waitHead: MAP_HEIGHT + 29,
    /** Lanes beside the pump islands, and the two pumps along each. The far one fills first. */
    pumpLanes: [MAP_HEIGHT + 29, MAP_HEIGHT + 33.5, MAP_HEIGHT + 36, MAP_HEIGHT + 40.5],
    pumpXs: [-46, -53],
    islands: [MAP_HEIGHT + 31.25, MAP_HEIGHT + 38.25],
    kiosk: { left: -67, right: -62, top: MAP_HEIGHT + 22, bottom: MAP_HEIGHT + 26.5 },
    tankerStop: { x: -45, y: MAP_HEIGHT + 25.2 },
  },
} as const;

export const BAY_COUNT = CAR_PARK.rows.length * CAR_PARK.baysPerRow;
export const WAY_IN = LEFT + 2.5;
export const WAY_OUT = RIGHT - 2.5;
export const NEAR_LANE = CAR_PARK.road.top + 1.8;
export const FAR_LANE = CAR_PARK.road.bottom - 1.8;
/** Between the two lanes, for overtaking and for the police. */
export const MIDDLE_LANE = (NEAR_LANE + FAR_LANE) / 2;
/** Where vehicles and pedestrians appear and disappear, well out of sight. */
export const ROAD_ENDS = { left: -110, right: 170 };
export const PATH_ENDS = { left: -60, right: 110 };
/** Line people walk along in front of the store. */
export const PATH_Y = MAP_HEIGHT + 2.4;

/**
 * Where drivers stop if the car park is full and they wait at the turning anyway, with everybody
 * behind them held up too.
 */
export const SPACE_QUEUE: Point = { x: WAY_IN - 5, y: NEAR_LANE };
/** Footpath from the bus stop, beside the car park. */
export const BUS_PATH = { x: LEFT - 2, y: CAR_PARK.road.top - 0.9 };
/** Pavement beside the front door of a bus at the stop, and beside the back door of a taxi. */
export const BUS_DOOR: Point = { x: CAR_PARK.busStop.x + 3.5, y: CAR_PARK.road.top + 0.3 };
export const TAXI_DOOR: Point = { x: CAR_PARK.taxiRank.x - 0.6, y: CAR_PARK.taxiRank.y - 1.1 };
export const SERVICE_X = (CAR_PARK.serviceRoad.left + CAR_PARK.serviceRoad.right) / 2;
export const DOCK_Y = (LAYOUT.backRooms.dock.from + LAYOUT.backRooms.dock.to + 1) / 2;

/** Length of each kind of vehicle, in tiles. */
export const VEHICLE_LENGTH: Readonly<Record<VehicleKind, number>> = {
  [VehicleKind.Car]: 4.1,
  [VehicleKind.Taxi]: 4.3,
  [VehicleKind.Moped]: 1.6,
  [VehicleKind.Bicycle]: 1.6,
  [VehicleKind.Bus]: 9,
  [VehicleKind.Lorry]: 10,
  [VehicleKind.Police]: 4.1,
  [VehicleKind.Ambulance]: 5.2,
  [VehicleKind.Tanker]: 10,
};

/** Not a number that any parking bay has. */
export const DOCK_BAY = 10_000;
export const POLICE_BAY = 10_001;
export const AMBULANCE_BAY = 10_002;
/** Well clear of the numbers that visitors have. */
export const OFFICER_IDS = [900_001, 900_002];
export const MEDIC_IDS = [900_011, 900_012];
/** Staff taken away in an ambulance have these added to their own number. */
export const PATIENT_IDS = { cashier: 910_000, guardian: 920_000 } as const;

/** Police cars and ambulances, which everybody makes way for. */
export function isEmergency(kind: VehicleKind): boolean {
  return kind === VehicleKind.Police || kind === VehicleKind.Ambulance;
}

export function isParkingBay(bay: number): boolean {
  const column = bay % CAR_PARK.baysPerRow;
  const { walkways, trolleyReturns, accessible } = CAR_PARK;
  if (column === walkways.entrance || column === walkways.exit) return false;
  if (bay < CAR_PARK.baysPerRow && accessible.some((each) => each === column)) return false;
  return !trolleyReturns.some((each) => each === column);
}

export function columnCentre(column: number): number {
  return CAR_PARK.firstBayX + (column + 0.5) * CAR_PARK.bayWidth;
}

export function nearestReturn(x: number): number {
  return CAR_PARK.trolleyReturns
    .map(columnCentre)
    .reduce((best, each) => (Math.abs(each - x) < Math.abs(best - x) ? each : best));
}

export function doorway({ x }: Point): Point {
  return { x: x + 0.7, y: MAP_HEIGHT + 0.2 };
}

export const entranceDoor = (): Point => doorway(LAYOUT.entrance);

/** Where the nth person waits for the doors to open: along the shop front, away from the entrance. */
export function lineSpot(place: number): Point {
  const perRow = 16;
  const door = entranceDoor();
  return {
    x: door.x + 0.9 * (1 + (place % perRow)),
    y: MAP_HEIGHT + 0.8 + Math.floor(place / perRow) * 1.1,
  };
}
export const exitDoor = (): Point => doorway(LAYOUT.exit);

export function pathLength(route: readonly Point[]): number {
  return route
    .slice(1)
    .reduce((sum, to, i) => sum + Math.hypot(to.x - route[i].x, to.y - route[i].y), 0);
}

/** From a door to the kerb beside a waiting taxi. */
export function taxiRoute(door: Point): Point[] {
  const { x, y } = CAR_PARK.taxiRank;
  return [door, { x: door.x, y: PATH_Y }, { x, y: PATH_Y }, { x, y: y - 1.6 }];
}

/** From a door to `side`, beside a police car or behind an ambulance. */
export function crewRoute(door: Point, side: Point): Point[] {
  return [door, { x: door.x, y: PATH_Y - 0.5 }, side];
}

export function rowOf(bay: number): (typeof CAR_PARK.rows)[number] {
  return CAR_PARK.rows[Math.floor(bay / CAR_PARK.baysPerRow)];
}

export function bayCentre(bay: number): Point {
  if (bay === DOCK_BAY) {
    return { x: MAP_WIDTH + 0.3 + VEHICLE_LENGTH[VehicleKind.Lorry] / 2, y: DOCK_Y };
  }
  if (bay >= BAY_COUNT) {
    const { x, y, width, depth } = CAR_PARK.courierBays;
    return { x: x + (bay - BAY_COUNT + 0.5) * width, y: y + depth / 2 };
  }
  return {
    x: columnCentre(bay % CAR_PARK.baysPerRow),
    y: rowOf(bay).top + CAR_PARK.bayDepth / 2,
  };
}

/** Middle of the lane that a bay is reached from. */
export function laneOf(bay: number): number {
  const lane = bay >= BAY_COUNT ? 0 : rowOf(bay).lane;
  return CAR_PARK.lanes[lane] + CAR_PARK.laneWidth / 2;
}

/** Everybody parks nose in, except that lorries back up to the dock. */
export function bayHeading(bay: number): number {
  if (bay === DOCK_BAY || bay === POLICE_BAY || bay === AMBULANCE_BAY) return 0;
  return laneOf(bay) < bayCentre(bay).y ? Math.PI / 2 : -Math.PI / 2;
}

export function routeFromBay(bay: number): Point[] {
  return routeFromStore(bay, CAR_PARK.walkways.entrance, entranceDoor()).reverse();
}

/** From a door to the driver's door, by way of the crossing. The last stop but one is the boot. */
export function routeFromStore(bay: number, walkway: number, door: Point): Point[] {
  const centre = bayCentre(bay);
  if (bay >= BAY_COUNT) {
    return [door, { x: door.x, y: PATH_Y }, { x: centre.x, y: PATH_Y }, centre];
  }
  const towardsLane = laneOf(bay) < centre.y ? -1 : 1;
  const edge = centre.y + towardsLane * (CAR_PARK.bayDepth / 2 + 0.5);
  const x = columnCentre(walkway) + ((bay % 3) - 1) * 0.5;
  return [
    door,
    { x, y: PATH_Y },
    { x, y: edge },
    { x: centre.x, y: edge },
    { x: centre.x + 1.15, y: centre.y },
  ];
}

/** From a door to a place in the line at the bus stop. */
export function busRoute(rng: Rng, door: Point): Point[] {
  return [
    door,
    { x: door.x, y: PATH_Y },
    { x: BUS_PATH.x, y: PATH_Y },
    { x: BUS_PATH.x, y: BUS_PATH.y },
    { x: CAR_PARK.busShelter.x + 0.5 + rng() * 6, y: BUS_PATH.y - rng() * 0.8 },
  ];
}
