import { MAP_HEIGHT, SHOP_WIDTH, STEP_SECONDS, STOCK, TILE_SIZE } from '../data';
import { VEHICLE_LENGTH } from '../sim/CarPark';
import type { Vehicle, Walker } from '../sim/CarPark';
import type { Cashier } from '../sim/Cashier';
import type { Checkout } from '../sim/Checkout';
import type { Courier } from '../sim/Courier';
import { mobilityOf } from '../sim/Customer';
import type { Customer } from '../sim/Customer';
import type { Guardian } from '../sim/Guardian';
import { Carried } from '../sim/jobs';
import type { StaffJob } from '../sim/jobs';
import type { SecurityGuard } from '../sim/SecurityGuard';
import type { WarehouseWorker } from '../sim/Stockroom';
import { OrderStaffState, OrderState } from '../sim/Orders';
import type { OrderStaff } from '../sim/Orders';
import type { Store } from '../sim/Store';
import type { Officer, PoliceVisit } from '../sim/Police';
import type { Thief } from '../sim/Thief';
import { courierThought, grievance, thoughtFor } from '../sim/thoughts';
import type { Thought } from '../sim/thoughts';
import {
  Category,
  CheckoutKind,
  CheckoutPhase,
  CustomerProfile,
  CustomerState,
  CashierState,
  GuardianJob,
  GuardianState,
  HelpReason,
  Mobility,
  PoliceState,
  PalletLoad,
  Season,
  SecurityState,
  ThiefKind,
  ThiefState,
  VehicleKind,
  WarehouseState,
  Weather,
} from '../sim/types';
import type { Point, Viewport } from '../sim/types';
import { LAYOUT } from '../tileMap';
import type { Tile, TileMap } from '../tileMap';
import { lerp, project, screenToWorld } from '../utils';
import { paintFloor } from './floorArt';
import { forecourtFixtures } from './forecourtArt';
import { drawGrounds, outdoorFixtures, visible } from './groundsArt';
import type { View } from './groundsArt';
import { box, onFront, onSide, onTop, polygon } from './iso';
import { FONT, circle, ellipse, line, noise, pick, rect } from './paint';
import type { Ctx } from './paint';
import {
  Action,
  Carrying,
  GROCERIES,
  PERSON_HEIGHT,
  drawPerson,
  drawMoodFace,
  drawShopper,
  drawThought,
  drawLeftBehind,
  drawOrderBag,
  drawWetFloor,
  drawWetFloorSign,
  thoughtSize,
} from './peopleArt';
import type { Look, Pose, ThoughtIcon } from './peopleArt';
import {
  COUNTER_HEIGHT,
  Fixtures,
  GATE_HEIGHT,
  LAMP_HEIGHT,
  WALL_HEIGHT,
  drawBackWalls,
  drawFrontWalls,
} from './storeArt';
import { drawVehicle } from './vehicleArt';
import { drawWeather } from './weatherArt';

export const PROFILE_COLOURS: Readonly<Record<CustomerProfile, string>> = {
  [CustomerProfile.Lunch]: '#e0761f',
  [CustomerProfile.Regular]: '#7052b0',
  [CustomerProfile.Bulk]: '#1c7f88',
  [CustomerProfile.Alcohol]: '#bd2f60',
};

export const STAFF_COLOURS = {
  guardian: '#d8e021',
  cashier: '#23804a',
  security: '#24385c',
  police: '#2f6fe0',
  thief: '#2b2b2e',
  courier: '#12b5ad',
  warehouse: '#8a5a2e',
  orders: '#d6457f',
} as const;

type Person =
  | Customer
  | Guardian
  | Cashier
  | SecurityGuard
  | Officer
  | Thief
  | Courier
  | OrderStaff
  | WarehouseWorker
  | Walker;

const UMBRELLAS = ['#2c3a55', '#b3261e', '#3b3f42', '#d8a92c', '#4a7a5a'];
const SANTA = { headwear: '#c8232c', santa: true } as const;
const LIGHTS = ['#ffd24a', '#e0382d', '#59b7ff', '#6fe07a'];

interface Track extends Point {
  heading: number;
}

/** Something that has to be drawn in order of distance from the viewer. */
interface Drawable {
  depth: number;
  draw: () => void;
}

/** Where a customer is drawn, in tiles: nudged off centre so that crowds stay readable. */
export function customerSpot({ id, position }: Customer): Point {
  return {
    x: position.x + 0.5 + (((id * 7) % 7) - 3) / 36,
    y: position.y + 0.5 + (((id * 5) % 7) - 3) / 36,
  };
}

/** Direction somebody standing still should look, or null to keep facing the way they walked. */
function restingHeading(map: TileMap, customer: Customer): number | null {
  if (!customer.hasArrived) return null;
  if (customer.state === CustomerState.Queuing) return Math.PI / 2;
  const target = facingTile(map, customer);
  if (!target) return null;
  const dx = target.x - customer.position.x;
  const dy = target.y - customer.position.y;
  // Trolleys are parked alongside whatever their owner is using, not rammed into it.
  if (customer.profile === CustomerProfile.Bulk) {
    return Math.abs(dx) > Math.abs(dy) ? Math.PI / 2 : 0;
  }
  return Math.atan2(dy, dx);
}

/** The till being used or the shelf being browsed. */
function facingTile(map: TileMap, customer: Customer): Point | null {
  if (customer.checkout?.current === customer) return customer.checkout.spot.machine;
  if (customer.state !== CustomerState.Browsing) return null;
  const { x, y } = customer.position;
  const neighbours = [
    { x: x + 1, y },
    { x: x - 1, y },
    { x, y: y - 1 },
    { x, y: y + 1 },
  ];
  return (
    neighbours.find((tile) => map.inBounds(tile.x, tile.y) && map.at(tile.x, tile.y).category) ??
    null
  );
}

/** What a customer's hands are doing, if they have stopped. */
function customerAction({ id, state, rowing, abandoned }: Customer): Action {
  if (rowing > 0) return Action.Arguing;
  switch (state) {
    case CustomerState.Browsing:
      return Action.Reaching;
    case CustomerState.Scanning:
      return Action.Scanning;
    case CustomerState.Paying:
    case CustomerState.AtGate:
      return Action.Tapping;
    case CustomerState.AwaitingHelp:
      return Action.Talking;
    default:
      return abandoned || noise(id, 31) < 0.35 ? Action.Waiting : Action.Phone;
  }
}

const GUARDIAN_ACTIONS: Readonly<Record<GuardianJob, Action>> = {
  [GuardianJob.Walking]: Action.Radio,
  [GuardianJob.Cleaning]: Action.Wiping,
  [GuardianJob.Helping]: Action.Talking,
  [GuardianJob.Tidying]: Action.Reaching,
};

/** How full the shelves that match are, 0 to 1. */
function stockOf(map: TileMap, matches: (shelf: Tile) => boolean): number {
  const shelves = map.shelves.filter(matches);
  const stock = shelves.reduce((sum, shelf) => sum + shelf.stock, 0);
  return stock / Math.max(1, shelves.length * STOCK.shelfCapacity);
}

function stockBar(
  ctx: Ctx,
  x: number,
  y: number,
  width: number,
  height: number,
  level: number,
): void {
  const colour = level > 0.5 ? '#5fc35a' : level > 0.25 ? '#f0a92e' : '#e0382d';
  rect(ctx, x, y, width, height, '#20262a');
  rect(ctx, x + 1, y + 1, (width - 2) * level, height - 2, colour);
}

function courierLook(id: number, hasOrder: boolean): Look {
  return {
    id: 2000 - id,
    top: STAFF_COLOURS.courier,
    carrying: hasOrder ? Carrying.Bag : Carrying.Nothing,
    items: 0,
    headwear: '#e9ecec',
    backpack: STAFF_COLOURS.courier,
  };
}

function officerLook(id: number): Look {
  return {
    id: id + 900,
    top: STAFF_COLOURS.police,
    carrying: Carrying.Nothing,
    items: 0,
    vest: true,
    headwear: '#0e1013',
  };
}

const MOTORIST_TOPS = ['#3b4a5c', '#7a2e2e', '#2f6b4f', '#5c4a7a', '#8a6a2a', '#2b2b2b'];

function walkerLook(walker: Walker, seed: number): Look {
  const { id, profile, isThief, isOfficer, isMotorist, load } = walker;
  if (isOfficer) return officerLook(id - 900_001);
  if (isMotorist) {
    return { id, top: pick(MOTORIST_TOPS, noise(id, 41)), carrying: Carrying.Nothing, items: 0 };
  }
  let carrying = load.bag ? Carrying.Bag : Carrying.Nothing;
  if (load.trolley) carrying = Carrying.Trolley;
  if (isThief) {
    const top = STAFF_COLOURS.thief;
    return { id: id + 300, top, carrying, items: load.items * 2, headwear: '#1c1c1f' };
  }
  if (profile === null) return courierLook(id, load.bag ?? false);
  const mobility = mobilityOf(seed, id);
  // Shopping goes on a lap, in a scooter's basket or under the pushchair instead.
  if (mobility !== Mobility.OnFoot) carrying = Carrying.Nothing;
  return { id, top: PROFILE_COLOURS[profile], carrying, items: load.items, mobility };
}

/** Draws the store in an isometric view. Anything that can overlap is drawn from far to near. */
const CARRIED: Readonly<Record<Carried, Carrying>> = {
  [Carried.Cage]: Carrying.Cage,
  [Carried.Basket]: Carrying.Basket,
  [Carried.Trolley]: Carrying.Trolley,
};

/** What a member of staff has with them for the job they are doing. */
function carryingFor(run: StaffJob | null): Carrying {
  const carried = run?.carried;
  return carried ? CARRIED[carried] : Carrying.Nothing;
}

export class Renderer {
  private scenery: { map: TileMap; floor: HTMLCanvasElement; fixtures: Fixtures } | null = null;
  /** Remembers where people were last frame, to work out which way they face. */
  private readonly poses = new WeakMap<Person, Pose>();
  /** Where things were at the last two ticks, to draw smooth movement in between. */
  private readonly tracks = new WeakMap<
    Person | Vehicle,
    { from: Track; to: Track; tick: number }
  >();
  private tick = 0;
  private time = 0;
  /** How far from the last tick to the next, or 1 when there is no need to smooth anything. */
  private between = 1;

  private outdoors: { season: Season; fixtures: ReturnType<typeof outdoorFixtures> } | null = null;
  /** Extra headwear for staff at Christmas. */
  private staffHat: Pick<Look, 'headwear' | 'santa'> = {};

  /** The surroundings, in the current weather and in whatever it is replacing. */
  private readonly backdrops = new Map<Weather, { ctx: Ctx; key: string; map: TileMap }>();

  constructor(private readonly ctx: Ctx) {}

  /**
   * `time` is in seconds. It drives the weather and the lights, and stops while paused. `speed` is
   * how fast the simulation runs: when it is slow there are several frames to each tick.
   */
  draw(store: Store, viewport: Viewport, pixelRatio: number, time: number, speed: number): void {
    const { ctx } = this;
    this.time = time;
    this.tick = Math.round(store.clock / STEP_SECONDS);
    const framesPerTick = (STEP_SECONDS * 60) / speed;
    this.between = framesPerTick > 1 ? Math.min(1, store.sinceTick / STEP_SECONDS) : 1;
    const { camera, map } = store;
    if (this.scenery?.map !== map) {
      this.scenery = { map, floor: paintFloor(map), fixtures: new Fixtures(map) };
    }
    const { floor, fixtures } = this.scenery;
    const { x: left, y: top } = screenToWorld({ x: 0, y: 0 }, camera, viewport);
    const view: View = {
      left,
      top,
      right: left + viewport.width / camera.zoom,
      bottom: top + viewport.height / camera.zoom,
    };
    const lookThroughCamera = (target: Ctx): void => {
      target.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      target.translate(viewport.width / 2, viewport.height / 2);
      target.scale(camera.zoom, camera.zoom);
      target.translate(-camera.x, -camera.y);
      target.imageSmoothingQuality = 'high';
    };

    // The surroundings only change when the camera does, so they are kept between frames.
    const { canvas } = ctx;
    const key = [camera.x, camera.y, camera.zoom, canvas.width, canvas.height].join();
    const { weather } = store;
    const backdropIn = (kind: Weather): HTMLCanvasElement => {
      const kept = this.backdrops.get(kind);
      if (kept?.key === key && kept.map === map) return kept.ctx.canvas;
      const target = kept?.ctx ?? document.createElement('canvas').getContext('2d');
      if (!target) throw new Error('Canvas 2D is not available');
      this.backdrops.set(kind, { ctx: target, key, map });
      target.canvas.width = canvas.width;
      target.canvas.height = canvas.height;
      lookThroughCamera(target);
      drawGrounds(target, view, kind);
      onTop(target, 0, 0, 0, () =>
        target.drawImage(floor, 0, 0, map.width * TILE_SIZE, map.height * TILE_SIZE),
      );
      drawBackWalls(target, map);
      return target.canvas;
    };
    for (const kind of this.backdrops.keys()) {
      const isNeeded = kind === weather.now || (kind === weather.before && weather.ground < 1);
      if (!isNeeded) this.backdrops.delete(kind);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (weather.ground < 1) ctx.drawImage(backdropIn(weather.before), 0, 0);
    ctx.globalAlpha = weather.ground;
    ctx.drawImage(backdropIn(weather.now), 0, 0);
    ctx.globalAlpha = 1;
    lookThroughCamera(ctx);

    this.staffHat = store.config.season === Season.Christmas ? SANTA : {};
    const outside = this.outsideParts(store, view);
    for (const part of outside) if (part.behindGlass) part.draw();
    fixtures.refresh();
    const wetPatches = [
      ...store.spills.map((spill) => ({ ...spill, spilt: true })),
      ...store.warehouseWorkers
        .filter((each) => each.state === WarehouseState.Cleaning && each.isSettled)
        .map(({ position }) => ({ ...position, spilt: false })),
    ].map(({ x, y, spilt }) => ({ x: x + 0.5, y: y + 0.5, spilt }));
    for (const patch of wetPatches) drawWetFloor(ctx, patch, patch.spilt);
    for (const guardian of store.guardians) this.drawGuardianMarkings(guardian);

    const moving: Drawable[] = [
      ...store.checkouts.flatMap((checkout) => this.checkoutParts(checkout)),
      ...store.customers.map((customer) => this.customerPart(map, customer)),
      ...store.guardians.map((guardian) => this.guardianPart(guardian)),
      ...store.cashiers.map((cashier) => this.cashierPart(cashier)),
      ...store.goBacks.map(({ id, position, items, trolley }) => {
        const spot = { x: position.x + 0.5, y: position.y + 0.5 };
        return {
          depth: spot.x + spot.y,
          draw: () => drawLeftBehind(this.ctx, spot, { id, items: items.length, trolley }),
        };
      }),
      ...store.securityGuards.map((guard) => this.securityPart(guard)),
      ...(store.police ? this.policeParts(store.police) : []),
      ...store.thieves.map((thief) => this.thiefPart(thief)),
      ...store.couriers.map((courier) => this.courierPart(courier)),
      ...store.warehouseWorkers.map((worker) => this.warehousePart(worker)),
      ...store.orderStaff.map((member) => this.orderStaffPart(member)),
      ...this.orderBagParts(store),
      ...wetPatches.map(({ x, y }) => {
        const sign = { x: x + 0.3, y: y - 0.35 };
        return { depth: sign.x + sign.y, draw: () => drawWetFloorSign(ctx, sign) };
      }),
      ...this.gatePart(store),
    ].sort((a, b) => a.depth - b.depth);
    let next = 0;
    for (const fixture of fixtures.placed) {
      while (next < moving.length && moving[next].depth < fixture.depth) moving[next++].draw();
      const onScreen =
        fixture.x > view.left - 30 &&
        fixture.x < view.right + 30 &&
        fixture.y > view.top - 30 &&
        fixture.y < view.bottom + 65;
      if (onScreen) fixtures.draw(ctx, fixture);
    }
    while (next < moving.length) moving[next++].draw();

    drawFrontWalls(ctx, map);
    if (store.config.season === Season.Christmas) this.drawFairyLights(time);
    for (const part of outside) if (!part.behindGlass) part.draw();

    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (weather.sky < 1) {
      drawWeather(ctx, weather.before, 1 - weather.sky, camera, viewport, time);
    }
    drawWeather(ctx, weather.now, weather.sky, camera, viewport, time);
    lookThroughCamera(ctx);
    this.drawSigns(store);
    this.drawThoughts(store);
  }

  /** Cashiers, shopping on the belt, screens and status lamps. */
  private checkoutParts(checkout: Checkout): Drawable[] {
    const { ctx } = this;
    const { machine } = checkout.spot;
    const { x, y } = machine;
    const depth = x + y + 1;
    const locked = checkout.phase === CheckoutPhase.Help;
    const open = checkout.accepting;
    const light = locked || !open ? '#ff3b30' : checkout.current ? '#ffc83d' : '#7be07b';
    const lamp = (at: Point): void => {
      if (locked) circle(ctx, at.x, at.y, 9, 'rgba(255, 59, 48, 0.35)');
      circle(ctx, at.x, at.y, 4.4, '#20262a');
      circle(ctx, at.x, at.y, 3.2, light);
    };

    if (checkout.kind === CheckoutKind.Self) {
      const facesViewer = checkout.spot.stand.y > y;
      const drawScreen = (): void => {
        if (facesViewer) {
          onFront(ctx, x + 0.2, y + 0.34, 33.6, () => {
            rect(ctx, 1.4, 1.6, 16.4, 13, locked ? '#d8392f' : '#3d8fe0', 1);
            rect(ctx, 3, 4, 8, 1.6, 'rgba(255, 255, 255, 0.9)');
            rect(ctx, 3, 7.4, 5, 1.6, 'rgba(255, 255, 255, 0.65)');
            rect(ctx, 12.5, 4, 3.8, 7.5, locked ? '#ffd9d4' : '#8fe0a0', 0.8);
          });
        }
        lamp(project(x + 0.5, y + (facesViewer ? 0.29 : 0.71), LAMP_HEIGHT.self));
      };
      return [{ depth: depth + 0.01, draw: drawScreen }];
    }

    const customer = checkout.current;
    const items = customer?.hasArrived ? Math.min(10, customer.itemsLeft) : 0;
    const drawBelt = (): void => {
      // Far items first. The queue of shopping moves towards the scanner as it empties.
      for (let i = items - 1; i >= 0; i--) {
        const colour = pick(GROCERIES, noise(customer?.id ?? 0, i, 5));
        const along = y + 0.22 - Math.floor(i / 2) * 0.24;
        box(
          ctx,
          x + 0.74 - (i % 2) * 0.2,
          along,
          COUNTER_HEIGHT,
          0.15,
          0.17,
          4 + (i % 3) * 2,
          colour,
        );
      }
    };
    return [
      {
        depth: depth + 0.01,
        draw: () => {
          drawBelt();
          // A sign across the belt of a closed lane.
          if (!open) box(ctx, x + 0.45, y - 0.62, COUNTER_HEIGHT, 0.5, 0.06, 8, '#c9382f');
        },
      },
      { depth: x + y + 0.01, draw: () => lamp(project(x + 0.5, y - 0.88, LAMP_HEIGHT.manned)) },
    ];
  }

  private customerPart(map: TileMap, customer: Customer): Drawable {
    const spot = customerSpot(customer);
    const pose = this.updatePose(customer, spot, restingHeading(map, customer));
    const paid = customer.state === CustomerState.Leaving && !customer.abandoned;
    let carrying = paid ? Carrying.Bag : Carrying.Basket;
    if (customer.abandoned) carrying = Carrying.Nothing;
    if (customer.profile === CustomerProfile.Bulk && !customer.abandoned)
      carrying = Carrying.Trolley;
    if (customer.mobility !== Mobility.OnFoot) carrying = Carrying.Nothing;
    let items = customer.itemsPicked - customer.itemsScanned;
    if (paid) items = customer.basket.length;
    if (customer.abandoned) items = 0;
    const top = PROFILE_COLOURS[customer.profile];
    return {
      depth: spot.x + spot.y,
      draw: () => {
        drawShopper(this.ctx, pose, {
          id: customer.id,
          top,
          carrying,
          items,
          mobility: customer.mobility,
          action: customerAction(customer),
          time: this.time,
        });
        const seated =
          customer.mobility !== Mobility.OnFoot && customer.mobility !== Mobility.Pushchair;
        const face = project(pose.x, pose.y, PERSON_HEIGHT + (seated ? 2 : 8));
        drawMoodFace(this.ctx, face, customer.mood);
      },
    };
  }

  private guardianPart(guardian: Guardian): Drawable {
    const { run, request, state } = guardian;
    let facing: Point | null = run?.filling ?? null;
    if (request && state === GuardianState.Assisting) facing = request.checkout.spot.stand;
    if (state === GuardianState.HandingOver) facing = guardian.courier?.position ?? null;
    let action = Action.Talking;
    if (state === GuardianState.Patrolling) {
      facing = guardian.focus;
      action = GUARDIAN_ACTIONS[guardian.job];
    }
    if (state === GuardianState.Assisting) {
      const isDispute = request?.reason === HelpReason.Suspicion;
      action = isDispute ? Action.Talking : Action.Tapping;
    }
    if (run) action = Action.Reaching;
    if (state === GuardianState.CoolingOff) action = Action.Eating;
    return this.personPart(guardian, facing, {
      ...this.staffHat,
      seated: state === GuardianState.CoolingOff && guardian.isSettled,
      id: guardian.id + 900,
      action,
      top: STAFF_COLOURS.guardian,
      carrying: carryingFor(run),
      items: run?.load ?? 0,
      vest: true,
    });
  }

  private cashierPart(cashier: Cashier): Drawable {
    const { run, state, checkout, seat, position } = cashier;
    let facing: Point | null = run?.filling ?? null;
    if (state === CashierState.OnBreak) facing = seat.table;
    if (state === CashierState.OnTill || state === CashierState.Closing) {
      facing = { x: position.x + 1, y: position.y };
    }
    const { current } = checkout;
    let action = Action.Wiping;
    if (current?.hasArrived) action = current.itemsLeft > 0 ? Action.Scanning : Action.Tapping;
    if (current && current.rowing > 0) action = Action.Talking;
    if (run) action = Action.Reaching;
    if (state === CashierState.OnBreak) action = Action.Eating;
    return this.personPart(cashier, facing, {
      id: checkout.lane + 500,
      action,
      ...this.staffHat,
      top: STAFF_COLOURS.cashier,
      carrying: carryingFor(run),
      items: run?.load ?? 0,
      seated: state === CashierState.OnBreak,
    });
  }

  private securityPart(guard: SecurityGuard): Drawable {
    const { state, thief, suspect } = guard;
    let facing: Point | null = null;
    if (state === SecurityState.Detaining && thief) facing = thief.position;
    if (state === SecurityState.Attending && suspect) facing = suspect.checkout.spot.stand;
    return this.personPart(guard, facing, {
      id: guard.id + 700,
      action: state === SecurityState.Attending ? Action.Talking : Action.Radio,
      top: STAFF_COLOURS.security,
      carrying: Carrying.Nothing,
      items: 0,
      headwear: '#141d30',
    });
  }

  private courierPart(courier: Courier): Drawable {
    const { collection } = LAYOUT;
    const facing = courier.isWaiting
      ? { x: collection.counter.x - 2, y: courier.position.y }
      : null;
    return this.personPart(courier, facing, {
      ...courierLook(courier.id, courier.collected),
      action: courier.claimed ? Action.Talking : Action.Phone,
    });
  }

  private warehousePart(worker: WarehouseWorker): Drawable {
    let carrying = Carrying.PumpTruck;
    if (worker.load === PalletLoad.Full) carrying = Carrying.FullPallet;
    if (worker.load === PalletLoad.Empties) carrying = Carrying.EmptyPallets;
    if (worker.load === PalletLoad.Frozen) carrying = Carrying.FrozenPallet;
    if (worker.state === WarehouseState.Idle) carrying = Carrying.Nothing;
    if (worker.state === WarehouseState.MakingUpCage) carrying = Carrying.Cage;
    const mops =
      worker.state === WarehouseState.Cleaning || worker.state === WarehouseState.Mopping;
    if (mops) carrying = Carrying.Mop;
    const { job } = worker;
    if (job) carrying = carryingFor(job);
    let items = carrying === Carrying.Cage ? 80 : 0;
    if (job) items = job.load;
    return this.personPart(worker, job?.filling ?? null, {
      id: worker.id + 1200,
      action: mops ? undefined : Action.Reaching,
      top: STAFF_COLOURS.warehouse,
      carrying,
      items,
      working: mops && worker.isSettled,
      vest: true,
      headwear: '#f2c531',
    });
  }

  private orderStaffPart(member: OrderStaff): Drawable {
    const { counter } = LAYOUT.collection;
    const atCounter = { x: counter.x, y: member.position.y };
    const picking =
      member.state === OrderStaffState.Picking || member.state === OrderStaffState.Delivering;
    const handing = member.state === OrderStaffState.HandingOver;
    let action = Action.Waiting;
    if (member.state === OrderStaffState.Packing || picking) action = Action.Reaching;
    if (handing) action = Action.Talking;
    return this.personPart(member, picking ? null : atCounter, {
      id: member.id + 1300,
      top: STAFF_COLOURS.orders,
      carrying: picking ? Carrying.Basket : handing ? Carrying.Bag : Carrying.Nothing,
      items: member.load,
      working: member.isSettled && action === Action.Reaching,
      action,
    });
  }

  /** Bagged orders along the collection counter, oldest nearest the door. */
  private orderBagParts(store: Store): Drawable[] {
    const { counter } = LAYOUT.collection;
    const ready = store.orders.filter((order) => order.state === OrderState.Ready);
    const spaces = (counter.to - counter.from + 1) * 3;
    return ready.slice(0, spaces).map((order, i) => {
      const spot = { x: counter.x + 0.5, y: counter.to + 0.8 - i / 3 };
      return { depth: spot.x + spot.y + 0.3, draw: () => drawOrderBag(this.ctx, spot, order.id) };
    });
  }

  /** Vehicles, people and tall things outside, from far to near. */
  private outsideParts(store: Store, view: View): (Drawable & { behindGlass: boolean })[] {
    const { ctx } = this;
    const { carPark, config, weather } = store;
    const falling = weather.sky > 0.4 ? weather.now : weather.before;
    const wet = falling === Weather.Rain || falling === Weather.Snow;
    const bus = carPark.vehicles.find((each) => each.kind === VehicleKind.Bus && each.stopped);
    const parts: (Drawable & { behindGlass: boolean })[] = [];
    const add = (
      at: Point,
      margin: number,
      draw: () => void,
      behindGlass = false,
      depth = at.x + at.y,
    ): void => {
      if (visible(view, project(at.x, at.y), margin)) {
        parts.push({ depth, draw, behindGlass });
      }
    };
    if (this.outdoors?.season !== config.season) {
      this.outdoors = { season: config.season, fixtures: outdoorFixtures(config.season) };
    }
    for (const fixture of this.outdoors.fixtures) {
      add(fixture, 160, () => fixture.draw(ctx));
    }
    const signs = { dry: store.forecourt.dry, limit: config.fuelLimit };
    for (const fixture of forecourtFixtures(signs)) {
      add(fixture, 300, () => fixture.draw(ctx), false, fixture.depth);
    }
    for (const vehicle of carPark.vehicles) {
      const at = this.smooth(vehicle, vehicle);
      add(at, 260, () => {
        drawVehicle(ctx, vehicle, at, this.time);
        const isRidden = vehicle.legs.length > 0 && vehicle.owner !== null;
        const { kind } = vehicle;
        const { heading } = at;
        if (!isRidden || (kind !== VehicleKind.Moped && kind !== VehicleKind.Bicycle)) return;
        ctx.save();
        ctx.translate(0, -8);
        const pose = {
          x: at.x - Math.cos(heading) * 0.25,
          y: at.y - Math.sin(heading) * 0.25,
          heading,
          stride: 0,
          walking: false,
        };
        drawPerson(ctx, pose, { ...courierLook(vehicle.owner ?? 0, false), seated: true });
        ctx.restore();
      });
    }
    for (const walker of carPark.walkers) {
      const pose = this.updatePose(walker, walker.position, null);
      const look = walkerLook(walker, config.seed);
      look.time = this.time;
      // Waiting for a bus or a lift, or loading the boot.
      look.action = walker.steps.length > 0 ? Action.Reaching : Action.Phone;
      if (
        wet &&
        look.carrying !== Carrying.Trolley &&
        !look.backpack &&
        noise(walker.id, 8) > 0.35
      ) {
        look.umbrella = pick(UMBRELLAS, noise(walker.id, 9));
      }
      const nearDoor = [LAYOUT.entrance, LAYOUT.exit].some(
        (door) => Math.abs(door.x + 1 - walker.position.x) < 2.5,
      );
      const behindGlass = nearDoor && walker.position.y < MAP_HEIGHT + 1.5;
      // Buses are too long to go by how near their middle is: people at the door are behind them.
      const { x, y } = walker.position;
      const isBeside = bus && y < bus.y && Math.abs(x - bus.x) < VEHICLE_LENGTH[bus.kind] / 2 + 0.5;
      const depth = isBeside ? Math.min(x + y, bus.x + bus.y - 0.01) : x + y;
      add(walker.position, 60, () => drawShopper(ctx, pose, look), behindGlass, depth);
    }
    return parts.sort((a, b) => a.depth - b.depth);
  }

  private drawFairyLights(time: number): void {
    const { ctx } = this;
    for (let i = 0; i < SHOP_WIDTH * 2; i++) {
      const sag = Math.abs((i % 8) - 4) * 1.6;
      const { x, y } = project(i / 2, MAP_HEIGHT - 0.4, 37 + sag);
      const colour = LIGHTS[i % LIGHTS.length];
      ctx.globalAlpha = Math.sin(time * 2.5 + i * 1.9) > -0.3 ? 1 : 0.4;
      circle(ctx, x, y, 2.2, colour);
    }
    ctx.globalAlpha = 1;
  }

  private policeParts({ officers, matter, state }: PoliceVisit): Drawable[] {
    return officers.map((officer) => {
      // One asks the questions and the other writes down the answers.
      const takesNotes = officer.id === 1 && state === PoliceState.Questioning;
      const action = takesNotes ? Action.Writing : Action.Talking;
      return this.personPart(officer, matter?.position ?? null, {
        ...officerLook(officer.id),
        action,
      });
    });
  }

  private thiefPart(thief: Thief): Drawable {
    // Staff take the trolley back once its owner has been led aside.
    const ledAside = thief.caught && thief.state !== ThiefState.Detained;
    const isDash = thief.kind === ThiefKind.TrolleyDash && !ledAside;
    const part = this.personPart(thief, null, {
      id: thief.id + 300,
      action: thief.state === ThiefState.Taking ? Action.Reaching : Action.Talking,
      top: STAFF_COLOURS.thief,
      carrying: isDash ? Carrying.Trolley : Carrying.Nothing,
      // A trolley dash is all bulky things, so it looks fuller than the same number of groceries.
      items: thief.items * 2,
      headwear: '#1c1c1f',
    });
    if (!thief.noticed) return part;
    return {
      depth: part.depth,
      draw: () => {
        part.draw();
        const { x, y } = project(
          thief.position.x + 0.5,
          thief.position.y + 0.5,
          // Clear of the heads of whoever is standing round them.
          PERSON_HEIGHT + (ledAside ? 34 : 12),
        );
        const text = thief.caught ? thief.state : 'Stop, thief!';
        this.sign(text, { x, y }, '#b3261e');
      },
    };
  }

  /** Somebody whose position is the middle of a tile, looking at `facing` when standing still. */
  private personPart(
    person: Exclude<Person, Customer>,
    facing: Point | null,
    look: Look,
  ): Drawable {
    const { position } = person;
    const spot = { x: position.x + 0.5, y: position.y + 0.5 };
    let resting = facing ? Math.atan2(facing.y - position.y, facing.x - position.x) : null;
    // Cages are parked alongside the shelf, not rammed into it.
    if (look.carrying === Carrying.Cage && resting !== null) {
      resting = Math.abs(Math.cos(resting)) > 0.5 ? Math.PI / 2 : 0;
    }
    const pose = this.updatePose(person, spot, resting);
    // Keeps the mop moving while its owner stands still.
    if (look.working) pose.stride += 0.07;
    return {
      depth: spot.x + spot.y,
      draw: () => drawPerson(this.ctx, pose, { ...look, time: this.time }),
    };
  }

  /** The glass flap of the receipt barrier, which swings away while somebody walks through. */
  private gatePart({ gate, map, customers }: Store): Drawable[] {
    if (!gate) return [];
    const x = map.gateQueue[0].x + 1;
    const { y } = map.gateQueue[0];
    const passing = customers.some(
      ({ position }) => Math.abs(position.x - x) < 0.9 && Math.abs(position.y - y) < 0.5,
    );
    const colour = passing ? '#7be07b' : gate.isScanning ? '#ffc83d' : '#ff3b30';
    const draw = (): void => {
      const { ctx } = this;
      if (!passing) {
        polygon(
          ctx,
          [
            project(x + 0.5, y + 0.8, GATE_HEIGHT - 2),
            project(x + 0.5, y + 0.2, GATE_HEIGHT - 2),
            project(x + 0.5, y + 0.2, 4),
            project(x + 0.5, y + 0.8, 4),
          ],
          'rgba(235, 90, 70, 0.55)',
        );
      }
      const lamp = project(x + 0.7, y + 0.89, GATE_HEIGHT + 4);
      circle(ctx, lamp.x, lamp.y, 3.4, '#20262a');
      circle(ctx, lamp.x, lamp.y, 2.4, colour);
    };
    return [{ depth: x + y + 1.01, draw }];
  }

  /** A ring on the floor, and a line to the lane they are heading for. */
  private drawGuardianMarkings({ position, request, state }: Guardian): void {
    const { ctx } = this;
    const here = project(position.x + 0.5, position.y + 0.5);
    if (request && state === GuardianState.Responding) {
      const { stand } = request.checkout.spot;
      const there = project(stand.x + 0.5, stand.y + 0.5);
      ctx.setLineDash([6, 5]);
      line(ctx, [here.x, here.y, there.x, there.y], 'rgba(179, 38, 30, 0.65)', 2);
      ctx.setLineDash([]);
    }
    ellipse(ctx, here.x, here.y, 20, 10, 'rgba(200, 210, 20, 0.55)');
  }

  /** Where something is between the last two ticks. Everything is drawn a tenth of a second late. */
  private smooth(key: Person | Vehicle, now: Track): Track {
    let track = this.tracks.get(key);
    const copy = { x: now.x, y: now.y, heading: now.heading };
    if (!track) {
      track = { from: copy, to: copy, tick: this.tick };
      this.tracks.set(key, track);
    } else if (track.tick !== this.tick) {
      track = { from: track.to, to: copy, tick: this.tick };
      this.tracks.set(key, track);
    }
    const { from, to } = track;
    const turn = Math.atan2(
      Math.sin(to.heading - from.heading),
      Math.cos(to.heading - from.heading),
    );
    return {
      x: lerp(from.x, to.x, this.between),
      y: lerp(from.y, to.y, this.between),
      heading: from.heading + turn * this.between,
    };
  }

  /** Derives facing and walking from movement since the last frame, turning smoothly. */
  private updatePose(person: Person, position: Point, resting: number | null): Pose {
    const to = this.smooth(person, { ...position, heading: 0 });
    let pose = this.poses.get(person);
    if (!pose) {
      pose = { ...to, heading: -Math.PI / 2, stride: 0, walking: false };
      this.poses.set(person, pose);
    }
    const dx = to.x - pose.x;
    const dy = to.y - pose.y;
    const moved = Math.hypot(dx, dy);
    pose.walking = moved > 0.0006;
    const target = pose.walking ? Math.atan2(dy, dx) : (resting ?? pose.heading);
    const turn = Math.atan2(Math.sin(target - pose.heading), Math.cos(target - pose.heading));
    pose.heading += turn * 0.25;
    // Capped so that legs do not blur at high simulation speeds.
    pose.stride += Math.min(moved * 7, 0.6);
    pose.x = to.x;
    pose.y = to.y;
    return pose;
  }

  private drawThoughts(store: Store): void {
    const { zoom } = store.camera;
    const { width, height } = thoughtSize(zoom);
    const placed: Point[] = [];
    interface Bubble {
      icon: ThoughtIcon;
      thought: Thought;
      head: Point;
      seconds: number;
    }
    const all: Bubble[] = [];
    for (const { current, help } of store.checkouts) {
      if (!current || !help || current.rowing > 0) continue;
      const { x, y } = customerSpot(current);
      const seconds = store.clock - help.raisedAt;
      const thought = thoughtFor(help.reason, seconds);
      all.push({ icon: help.reason, thought, head: project(x, y, PERSON_HEIGHT), seconds });
    }
    for (const customer of store.customers) {
      if (customer.rowing <= 0) continue;
      const { x, y } = customerSpot(customer);
      const thought = { text: grievance(customer), annoyed: true };
      const seconds = customer.rowing;
      all.push({ icon: 'anger', thought, head: project(x, y, PERSON_HEIGHT), seconds });
    }
    for (const { isAtCounter, position, waited } of store.couriers) {
      if (!isAtCounter) continue;
      const head = project(position.x + 0.5, position.y + 0.5, PERSON_HEIGHT);
      all.push({ icon: 'order', thought: courierThought(waited), head, seconds: waited });
    }
    const bubbles = all
      // Nearest first: bubbles further back are lifted clear of those in front.
      .sort((a, b) => b.head.y - a.head.y)
      .map((bubble) => {
        let lift = 0;
        const overlaps = (other: Point): boolean =>
          Math.abs(other.x - bubble.head.x) < width &&
          Math.abs(other.y - (bubble.head.y - lift)) < height;
        for (let hit = placed.find(overlaps); hit; hit = placed.find(overlaps)) {
          lift = bubble.head.y - hit.y + height;
        }
        placed.push({ x: bubble.head.x, y: bubble.head.y - lift });
        return { ...bubble, lift };
      });
    for (const { icon, thought, head, seconds, lift } of bubbles.reverse()) {
      drawThought(this.ctx, head, lift, icon, thought, seconds, zoom);
    }
  }

  private drawSigns(store: Store): void {
    const { units, entrance, exit } = LAYOUT;
    // Aisle signs hang between neighbouring units, and show how much is left of what they name.
    const aisleSigns = units.slice(0, -1).map((unit, index) => {
      const next = units[index + 1];
      const level = stockOf(
        store.map,
        (shelf) =>
          shelf.category === unit.right &&
          (shelf.x === unit.x + 1 || (shelf.x === next.x && shelf.y > 1)),
      );
      const at = project(unit.x + 3, 3.6, 52);
      this.sign(`${index + 1}  ${unit.right}`, at, '#25513f', level);
      return at;
    });
    const self = store.map.lanes.find((lane) => lane.kind === CheckoutKind.Self);
    if (self) {
      const last = self.queue[self.queue.length - 1];
      this.sign('Self-checkout', project(last.x + 1, last.y, 46), '#1d5da6');
    }
    this.drawWallLevels(store);
    for (const worker of [...store.cashiers, ...store.guardians]) {
      if (!worker.run?.filling) continue;
      const { x, y } = worker.position;
      const at = project(x + 0.5, y + 0.5, PERSON_HEIGHT + 14);
      const behind = aisleSigns.find(
        (sign) => Math.abs(sign.x - at.x) < 100 && Math.abs(sign.y - at.y) < 26,
      );
      this.sign(worker.run.sign, behind ? { x: at.x, y: behind.y - 26 } : at, '#8a5a14');
    }
    const { wallX, dividerY, freezer } = LAYOUT.backRooms;
    const freezerSign = project(wallX + 6, freezer + 2, 54);
    this.sign('Freezer −20°C', freezerSign, '#2f6f9e', store.stockroom.fill('frozen'));
    this.sign('Staff restaurant', project(wallX + 6, dividerY + 1, 42), '#3f6f9a');
    const { counter } = LAYOUT.collection;
    this.sign('Order collection', project(counter.x, counter.from, 60), '#0b7f79');
    for (const [text, door] of [
      ['Entrance', entrance],
      ['Exit', exit],
    ] as const) {
      this.sign(text, project(door.x + 1, door.y + 0.6, 54), '#25513f');
    }
  }

  /** Bars under the department names on the walls. */
  private drawWallLevels({ map, stockroom }: Store): void {
    const { ctx } = this;
    const { foodToGo, backWall, produceRows } = LAYOUT;
    const barY = WALL_HEIGHT - 37;
    const bar = (middle: number, level: number): void =>
      stockBar(ctx, middle * TILE_SIZE - 48, 0, 96, 5, level);
    for (const { category, from, to } of backWall) {
      const level = stockOf(map, (each) => each.y === 1 && each.category === category);
      onFront(ctx, from, 1, barY, () => bar((to - from + 1) / 2, level));
    }
    onFront(ctx, SHOP_WIDTH, 1, barY, () =>
      bar((map.width - SHOP_WIDTH) / 2, stockroom.fill('ambient')),
    );
    const isProduce = (each: Tile): boolean =>
      each.category === Category.Produce && each.y <= produceRows[produceRows.length - 1];
    onSide(ctx, 1, 8, barY, () => bar(2.8, stockOf(map, isProduce)));
    if (map.hasFoodToGo) {
      const level = stockOf(map, (each) => each.category === Category.FoodToGo);
      const { wallFrom, wallTo } = foodToGo;
      onSide(ctx, 1, wallTo + 1, barY, () => bar((wallTo - wallFrom + 1) / 2, level));
    }
  }

  private sign(text: string, { x, y }: Point, background: string, level?: number): void {
    const { ctx } = this;
    ctx.font = `700 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 14;
    rect(ctx, x - width / 2 + 1.5, y - 8, width, 20, 'rgba(0, 0, 0, 0.25)', 3);
    rect(ctx, x - width / 2, y - 10, width, 20, background, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x, y + 0.5);
    if (level !== undefined) stockBar(ctx, x - width / 2, y + 10, width, 5, level);
  }
}

export const LANE_NAMES: Readonly<Record<CheckoutKind, string>> = {
  [CheckoutKind.Self]: 'Self-checkout',
  [CheckoutKind.Manned]: 'Manned checkout',
};
