import { describe, expect, it } from 'vitest';
import { MEDICAL, TRADING } from '../../src/data';
import type { Patient } from '../../src/sim/Ambulance';
import { Store } from '../../src/sim/Store';
import { whereIs } from '../../src/sim/store/Medical';
import {
  AmbulanceState,
  CashierState,
  CustomerState,
  GuardianState,
  PatientKind,
  VehicleKind,
} from '../../src/sim/types';
import type { SimConfig } from '../../src/sim/types';

const SEEDS = [1, 2, 3, 4];

/** A store that has been open, and busy, for half an hour. */
function openStore(config: Partial<SimConfig>): Store {
  // Opens at midday, so that the store is busy from the start.
  const store = new Store({ opensAt: 12, guardians: 2, ...config });
  store.advance(TRADING.before + 1800);
  return store;
}

/** Runs until the ambulance has been and gone, noting when it changed state. */
function followCall(store: Store): Map<AmbulanceState, number> {
  const changes = new Map<AmbulanceState, number>();
  for (let i = 0; i < 4 * 3600 && store.medical.call; i++) {
    store.advance(1);
    const state = store.medical.call?.state ?? AmbulanceState.Gone;
    if (!changes.has(state)) changes.set(state, store.clock);
  }
  // Until it drives off, with everybody aboard.
  for (let i = 0; i < 300 && !store.carPark.ambulance.departed; i++) store.advance(1);
  // The news follows a moment later.
  store.advance(1);
  return changes;
}

function notices(store: Store): string[] {
  const seen: string[] = [];
  store.events.on('notice', ({ text }) => seen.push(text));
  return seen;
}

describe('a customer taken ill', () => {
  it('gets first aid, waits for the ambulance and leaves on a stretcher, not as a walk-out', () => {
    let leftShopping = 0;
    for (const seed of SEEDS) {
      const store = openStore({ seed });
      const news = notices(store);
      const calledAt = store.clock;
      const patient = store.medical.strike(PatientKind.Customer) as Patient;
      expect(patient).not.toBeNull();
      const customer = store.customers.find(({ id }) => id === patient.id);
      expect(customer?.state).toBe(CustomerState.Unwell);
      expect(news[0]).toMatch(/^A customer has collapsed .+: ambulance called$/);
      const aider = store.guardians.find(({ state }) => state === GuardianState.FirstAid);
      expect(aider).toBeDefined();
      // Only one at a time.
      expect(store.medical.strike(PatientKind.Customer)).toBeNull();

      const picked = customer?.picked.length ?? 0;
      const before = store.getStats();
      const changes = followCall(store);
      const arrived = (changes.get(AmbulanceState.Entering) ?? Infinity) - calledAt;
      expect(arrived).toBeGreaterThanOrEqual(MEDICAL.response[0]);
      expect(arrived).toBeLessThanOrEqual(MEDICAL.response[1] + 1);
      expect(changes.has(AmbulanceState.Treating)).toBe(true);
      expect(aider?.state).not.toBe(GuardianState.FirstAid);

      const after = store.getStats();
      expect(store.customers).not.toContain(customer);
      expect(store.departures.some(({ id }) => id === patient.id)).toBe(false);
      expect(customer?.walkedOutWhy).toBeNull();
      expect(after.medical).toMatchObject({ customersIll: 1, staffIll: 0, ambulanceCalls: 1 });
      expect(after.medical.firstAidSeconds).toBeGreaterThan(0);
      expect(after.medical.avgResponseSeconds).toBeCloseTo(arrived, -1);
      // Their shopping is left behind for staff to put back.
      const dropped = after.walkOuts.goBacks - before.walkOuts.goBacks;
      if (picked > 0) {
        leftShopping++;
        expect(dropped).toBeGreaterThanOrEqual(1);
      }
      expect(news).toContain('Ambulance has arrived');
      expect(news).toContain('Ambulance has left with a customer');
    }
    expect(leftShopping).toBeGreaterThan(0);
  });

  it('is counted as neither a walk-out nor a lost customer', () => {
    const store = openStore({ seed: 5 });
    const patient = store.medical.strike(PatientKind.Customer) as Patient;
    const customer = store.customers.find(({ id }) => id === patient.id);
    expect(customer).toBeDefined();
    // Nothing but the paramedics moves them.
    const spot = { ...patient.position };
    store.advance(60);
    expect(patient.position).toEqual(spot);
    followCall(store);
    const stats = store.getStats();
    expect(store.departures.some(({ id }) => id === patient.id)).toBe(false);
    // Neither served, nor gone without buying, nor still in the store.
    const { customersServed, customersAbandoned, customersInStore, medical } = stats;
    expect(customersServed + customersAbandoned + customersInStore + medical.customersIll).toBe(
      stats.totalCustomers,
    );
  });
});

describe('staff taken ill', () => {
  it('closes a cashier’s lane for the rest of the day', () => {
    for (const seed of SEEDS) {
      const store = openStore({ seed, selfCheckoutRatio: 0.5 });
      let patient: Patient | null = null;
      // A cashier can only be taken ill at an empty till or on a break.
      for (let i = 0; i < 3600 && !patient; i++) {
        patient = store.medical.strike(PatientKind.Cashier);
        if (!patient) store.advance(1);
      }
      expect(patient).not.toBeNull();
      const cashier = store.cashiers.find((each) => each.isIll);
      expect(cashier?.state).toBe(CashierState.Unwell);
      const lane = cashier?.checkout;
      expect(lane?.staffed).toBe(false);
      followCall(store);
      expect(cashier?.state).toBe(CashierState.OffSick);
      for (let hour = 0; hour < 2; hour++) {
        store.advance(1800);
        expect(cashier?.state).toBe(CashierState.OffSick);
        expect(lane?.staffed).toBe(false);
        expect(lane?.accepting).toBe(false);
      }
      // Others may have been taken ill since.
      expect(store.getStats().medical.staffIll).toBeGreaterThanOrEqual(1);
    }
  });

  it('sends a guardian home, with the other one giving first aid', () => {
    for (const seed of SEEDS) {
      const store = openStore({ seed });
      const news = notices(store);
      const patient = store.medical.strike(PatientKind.Guardian) as Patient;
      expect(patient).not.toBeNull();
      const ill = store.guardians.find((each) => each.isIll);
      const other = store.guardians.find((each) => each !== ill);
      expect(ill?.state).toBe(GuardianState.Unwell);
      expect(other?.state).toBe(GuardianState.FirstAid);
      expect(store.guardianCount).toBe(1);
      expect(store.canWalkAway(other!)).toBe(false);
      followCall(store);
      expect(ill?.state).toBe(GuardianState.OffSick);
      expect(other?.state).not.toBe(GuardianState.FirstAid);
      store.advance(1800);
      expect(ill?.state).toBe(GuardianState.OffSick);
      expect(store.guardianCount).toBe(1);
      expect(news).toContain('Ambulance has left with a guardian');
    }
  });

  it('finds nobody to take ill when there is nobody of that kind', () => {
    const store = openStore({ seed: 1, selfCheckoutRatio: 1, guardians: 0 });
    expect(store.medical.strike(PatientKind.Cashier)).toBeNull();
    expect(store.medical.strike(PatientKind.Guardian)).toBeNull();
    expect(store.medical.call).toBeNull();
  });
});

describe('the ambulance', () => {
  it('comes down the road with its crew and leaves with the patient', () => {
    const store = openStore({ seed: 2 });
    store.medical.strike(PatientKind.Customer);
    let seen = false;
    let patientOutside = false;
    for (let i = 0; i < 4 * 3600 && !store.carPark.ambulance.departed; i++) {
      store.advance(1);
      seen ||= store.carPark.vehicles.some(({ kind }) => kind === VehicleKind.Ambulance);
      patientOutside ||= store.carPark.walkers.some((each) => each.isPatient);
    }
    expect(seen).toBe(true);
    expect(patientOutside).toBe(true);
    expect(store.carPark.ambulance.departed).toBe(true);
  });

  it('names where somebody collapsed', () => {
    expect(whereIs({ x: 21, y: 8 })).toBe('in aisle 3');
    expect(whereIs({ x: 20, y: 24 })).toBe('near the checkouts');
    expect(whereIs({ x: 5, y: 26 })).toBe('by the entrance');
    expect(whereIs({ x: 4, y: 6 })).toBe('in fresh produce');
    expect(whereIs({ x: 21, y: 1 })).toBe('by the back wall');
  });
});
