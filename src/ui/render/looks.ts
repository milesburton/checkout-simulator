import { mobilityOf } from '../../sim/Customer';
import type { Customer } from '../../sim/Customer';
import { Carried } from '../../sim/jobs';
import type { StaffJob } from '../../sim/jobs';
import { MEDIC_IDS, PATIENT_IDS } from '../../sim/CarPark';
import type { Walker } from '../../sim/CarPark';
import {
  CheckoutKind,
  CustomerProfile,
  CustomerState,
  GuardianJob,
  Mobility,
} from '../../sim/types';
import { noise, pick } from '../paint';
import { Action, Carrying } from '../peopleArt';
import type { Look } from '../peopleArt';

/** How people look and what their hands are doing. */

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
  /** Paramedics wear dark green. */
  medic: '#174a31',
  thief: '#2b2b2e',
  courier: '#12b5ad',
  warehouse: '#8a5a2e',
  orders: '#d6457f',
  /** High-visibility orange, apart from the guardians' yellow. */
  marshal: '#f47c20',
} as const;

export const UMBRELLAS = ['#2c3a55', '#b3261e', '#3b3f42', '#d8a92c', '#4a7a5a'];
export const SANTA = { headwear: '#c8232c', santa: true } as const;

/** What a customer's hands are doing, if they have stopped. */
export function customerAction({ id, state, rowing, abandoned }: Customer): Action {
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

export const GUARDIAN_ACTIONS: Readonly<Record<GuardianJob, Action>> = {
  [GuardianJob.Walking]: Action.Radio,
  [GuardianJob.Cleaning]: Action.Wiping,
  [GuardianJob.Helping]: Action.Talking,
  [GuardianJob.Tidying]: Action.Reaching,
};

export function courierLook(id: number, hasOrder: boolean): Look {
  return {
    id: 2000 - id,
    top: STAFF_COLOURS.courier,
    carrying: hasOrder ? Carrying.Bag : Carrying.Nothing,
    items: 0,
    headwear: '#e9ecec',
    backpack: STAFF_COLOURS.courier,
  };
}

export function officerLook(id: number): Look {
  return {
    id: id + 900,
    top: STAFF_COLOURS.police,
    carrying: Carrying.Nothing,
    items: 0,
    vest: true,
    headwear: '#0e1013',
  };
}

/** A paramedic, numbered 0 or 1, pushing the stretcher or not. */
export function medicLook(id: number, pushing = false): Look {
  return {
    id: id + 950,
    top: STAFF_COLOURS.medic,
    carrying: pushing ? Carrying.Handles : Carrying.Nothing,
    items: 0,
    vest: true,
  };
}

/** Somebody taken ill, by the number they have outside: a customer, or a cashier or guardian. */
export function patientLook(id: number, profile: CustomerProfile | null): Look {
  const look: Look = { id, top: STAFF_COLOURS.cashier, carrying: Carrying.Nothing, items: 0 };
  if (profile) look.top = PROFILE_COLOURS[profile];
  else if (id >= PATIENT_IDS.guardian)
    Object.assign(look, { top: STAFF_COLOURS.guardian, vest: true });
  return look;
}

export const MOTORIST_TOPS = ['#3b4a5c', '#7a2e2e', '#2f6b4f', '#5c4a7a', '#8a6a2a', '#2b2b2b'];

export function walkerLook(walker: Walker, seed: number): Look {
  const { id, profile, isThief, isOfficer, isMotorist, load } = walker;
  if (isOfficer) return officerLook(id - 900_001);
  if (walker.isMedic) return medicLook(id - MEDIC_IDS[0], walker.boards !== null);
  if (walker.isPatient) return patientLook(id, profile);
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

export const CARRIED: Readonly<Record<Carried, Carrying>> = {
  [Carried.Cage]: Carrying.Cage,
  [Carried.Basket]: Carrying.Basket,
  [Carried.Trolley]: Carrying.Trolley,
};

/** What a member of staff has with them for the job they are doing. */
export function carryingFor(run: StaffJob | null): Carrying {
  const carried = run?.carried;
  return carried ? CARRIED[carried] : Carrying.Nothing;
}

export const LANE_NAMES: Readonly<Record<CheckoutKind, string>> = {
  [CheckoutKind.Self]: 'Self-checkout',
  [CheckoutKind.Manned]: 'Manned checkout',
};
