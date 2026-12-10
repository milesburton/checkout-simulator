import type { AmbulanceCall } from '../../sim/Ambulance';
import type { Cashier } from '../../sim/Cashier';
import type { Courier } from '../../sim/Courier';
import type { Customer } from '../../sim/Customer';
import type { Guardian } from '../../sim/Guardian';
import { OrderStaffState } from '../../sim/Orders';
import type { OrderStaff } from '../../sim/Orders';
import type { PoliceVisit } from '../../sim/Police';
import type { SecurityGuard } from '../../sim/SecurityGuard';
import type { WarehouseWorker } from '../../sim/Stockroom';
import type { Thief } from '../../sim/Thief';
import {
  AmbulanceState,
  CashierState,
  CustomerProfile,
  CustomerState,
  GuardianState,
  HelpReason,
  Mobility,
  PalletLoad,
  PoliceState,
  SecurityState,
  ThiefKind,
  ThiefState,
  WarehouseState,
} from '../../sim/types';
import type { Point } from '../../sim/types';
import { LAYOUT } from '../../tileMap';
import type { TileMap } from '../../tileMap';
import { project } from '../../utils';
import { noise } from '../paint';
import type { Ctx } from '../paint';
import {
  Action,
  Carrying,
  PERSON_HEIGHT,
  drawMoodFace,
  drawPatient,
  drawPerson,
  drawShopper,
} from '../peopleArt';
import type { Look } from '../peopleArt';
import { customerSpot, restingHeading } from './facing';
import {
  GUARDIAN_ACTIONS,
  PROFILE_COLOURS,
  STAFF_COLOURS,
  carryingFor,
  courierLook,
  customerAction,
  medicLook,
  officerLook,
  patientLook,
} from './looks';
import type { Motion } from './Motion';
import { sign } from './overlays';
import type { Drawable, Person } from './types';

/** Everybody inside the store, each ready to be drawn in order of depth. */
export class PeopleParts {
  /** Seconds of animation, which stop while paused. */
  time = 0;
  /** Extra headwear for staff at Christmas. */
  staffHat: Pick<Look, 'headwear' | 'santa'> = {};

  constructor(
    private readonly ctx: Ctx,
    private readonly motion: Motion,
  ) {}

  customer(map: TileMap, customer: Customer): Drawable {
    const spot = customerSpot(customer);
    const pose = this.motion.pose(customer, spot, restingHeading(map, customer));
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

  guardian(guardian: Guardian): Drawable {
    const { run, request, state } = guardian;
    let facing: Point | null = run?.filling ?? null;
    if (request && state === GuardianState.Assisting) facing = request.checkout.spot.stand;
    if (state === GuardianState.HandingOver) facing = guardian.courier?.position ?? null;
    if (state === GuardianState.FirstAid) facing = guardian.focus;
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
    return this.person(guardian, facing, {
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

  cashier(cashier: Cashier): Drawable {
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
    return this.person(cashier, facing, {
      id: checkout.lane + 500,
      action,
      ...this.staffHat,
      top: STAFF_COLOURS.cashier,
      carrying: carryingFor(run),
      items: run?.load ?? 0,
      seated: state === CashierState.OnBreak,
    });
  }

  security(guard: SecurityGuard): Drawable {
    const { state, thief, suspect } = guard;
    let facing: Point | null = null;
    if (state === SecurityState.Detaining && thief) facing = thief.position;
    if (state === SecurityState.Attending && suspect) facing = suspect.checkout.spot.stand;
    return this.person(guard, facing, {
      id: guard.id + 700,
      action: state === SecurityState.Attending ? Action.Talking : Action.Radio,
      top: STAFF_COLOURS.security,
      carrying: Carrying.Nothing,
      items: 0,
      headwear: '#141d30',
    });
  }

  courier(courier: Courier): Drawable {
    const { collection } = LAYOUT;
    const facing = courier.isWaiting
      ? { x: collection.counter.x - 2, y: courier.position.y }
      : null;
    return this.person(courier, facing, {
      ...courierLook(courier.id, courier.collected),
      action: courier.claimed ? Action.Talking : Action.Phone,
    });
  }

  warehouse(worker: WarehouseWorker): Drawable {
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
    return this.person(worker, job?.filling ?? null, {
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

  orderStaff(member: OrderStaff): Drawable {
    const { counter } = LAYOUT.collection;
    const atCounter = { x: counter.x, y: member.position.y };
    const picking =
      member.state === OrderStaffState.Picking || member.state === OrderStaffState.Delivering;
    const handing = member.state === OrderStaffState.HandingOver;
    let action = Action.Waiting;
    if (member.state === OrderStaffState.Packing || picking) action = Action.Reaching;
    if (handing) action = Action.Talking;
    return this.person(member, picking ? null : atCounter, {
      id: member.id + 1300,
      top: STAFF_COLOURS.orders,
      carrying: picking ? Carrying.Basket : handing ? Carrying.Bag : Carrying.Nothing,
      items: member.load,
      working: member.isSettled && action === Action.Reaching,
      action,
    });
  }

  police({ officers, matter, state }: PoliceVisit): Drawable[] {
    return officers.map((officer) => {
      // One asks the questions and the other writes down the answers.
      const takesNotes = officer.id === 1 && state === PoliceState.Questioning;
      const action = takesNotes ? Action.Writing : Action.Talking;
      return this.person(officer, matter?.position ?? null, {
        ...officerLook(officer.id),
        action,
      });
    });
  }

  /** The patient, on the floor or on the stretcher, and the paramedics with them. */
  ambulance(call: AmbulanceCall): Drawable[] {
    const { patient, medics, state, onStretcher } = call;
    const spot = { x: patient.position.x + 0.5, y: patient.position.y + 0.5 };
    const heading = onStretcher ? call.heading : noise(patient.id, 43) * Math.PI * 2;
    const look = patientLook(patient.id, patient.profile);
    const parts: Drawable[] = [
      {
        depth: spot.x + spot.y,
        draw: () => drawPatient(this.ctx, { ...spot, heading }, look, onStretcher),
      },
    ];
    for (const medic of medics) {
      // One sees to the patient while the other takes notes.
      let action = medic.id === 0 ? Action.Reaching : Action.Writing;
      if (state !== AmbulanceState.Treating) action = Action.Talking;
      const look = { ...medicLook(medic.id, onStretcher), action };
      parts.push(this.person(medic, onStretcher ? null : patient.position, look));
    }
    return parts;
  }

  thief(thief: Thief): Drawable {
    // Staff take the trolley back once its owner has been led aside.
    const ledAside = thief.caught && thief.state !== ThiefState.Detained;
    const isDash = thief.kind === ThiefKind.TrolleyDash && !ledAside;
    const part = this.person(thief, null, {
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
        sign(this.ctx, text, { x, y }, '#b3261e');
      },
    };
  }

  /** Somebody whose position is the middle of a tile, looking at `facing` when standing still. */
  private person(person: Exclude<Person, Customer>, facing: Point | null, look: Look): Drawable {
    const { position } = person;
    const spot = { x: position.x + 0.5, y: position.y + 0.5 };
    let resting = facing ? Math.atan2(facing.y - position.y, facing.x - position.x) : null;
    // Cages are parked alongside the shelf, not rammed into it.
    if (look.carrying === Carrying.Cage && resting !== null) {
      resting = Math.abs(Math.cos(resting)) > 0.5 ? Math.PI / 2 : 0;
    }
    const pose = this.motion.pose(person, spot, resting);
    // Keeps the mop moving while its owner stands still.
    if (look.working) pose.stride += 0.07;
    return {
      depth: spot.x + spot.y,
      draw: () => drawPerson(this.ctx, pose, { ...look, time: this.time }),
    };
  }
}
