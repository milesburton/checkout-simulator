import { MEDICAL } from '../../data';
import { LAYOUT } from '../../tileMap';
import { createRng, randomChoice, randomExponential, randomRange } from '../../utils';
import type { Rng } from '../../utils';
import { AmbulanceCall, spotsAround } from '../Ambulance';
import type { Patient } from '../Ambulance';
import { Cashier } from '../Cashier';
import { PATIENT_IDS } from '../carPark/layout';
import { Customer } from '../Customer';
import type { Guardian } from '../Guardian';
import { AmbulanceState, CashierState, CustomerState, GuardianState, PatientKind } from '../types';
import type { Point } from '../types';
import type { StoreContext } from './context';
import type { GoBackPile } from './GoBackPile';
import type { Staffing } from './Staffing';

/** What the medical department needs from the rest of the store. */
export interface MedicalDeps {
  customers(): readonly Customer[];
  /** Takes somebody out of the store for good, without counting them as having left. */
  remove(customer: Customer): void;
}

type Person = Customer | Cashier | Guardian;

interface Care {
  lifted(): void;
  /** Takes the patient off the books. Returns who they were, for the news. */
  gone(): string;
}

/** Where somebody is, for the news feed. */
export function whereIs({ x, y }: Point): string {
  const { units, shelfRows, stagingY, penX } = LAYOUT;
  if (y >= stagingY) return x < penX ? 'by the entrance' : 'near the checkouts';
  if (x < units[0].x) return 'in fresh produce';
  const aisle = units.findIndex(
    (unit, i) => i < units.length - 1 && x >= unit.x + 2 && x < units[i + 1].x,
  );
  const inAisles = y >= shelfRows[0] - 1 && y <= shelfRows[shelfRows.length - 1] + 1;
  if (aisle >= 0 && inAisles) return `in aisle ${aisle + 1}`;
  return y < shelfRows[0] ? 'by the back wall' : 'on the shop floor';
}

/**
 * Customers and staff who are taken ill. A free guardian gives first aid while an ambulance comes,
 * and the paramedics take the patient away. One at a time: nobody else is taken ill meanwhile.
 * Staff who are taken ill are off for the rest of the day.
 */
export class Medical {
  call: AmbulanceCall | null = null;
  /** The guardian looking after the patient until the paramedics take over. */
  firstAider: Guardian | null = null;

  private next: number;
  /** News of the ambulance leaving, once it has. */
  private farewell: string | null = null;
  /** Who is taken ill, and when. */
  private readonly illnessRng: Rng;
  /** How long the ambulance and the treatment take. */
  private readonly careRng: Rng;
  /** What happens to the patient as they are lifted on to the stretcher, and once they have gone. */
  private care: Care = { lifted: () => {}, gone: () => '' };

  constructor(
    private readonly store: StoreContext,
    private readonly staffing: Staffing,
    private readonly pile: GoBackPile,
    private readonly deps: MedicalDeps,
  ) {
    const { seed } = store.config;
    this.illnessRng = createRng(seed ^ 0x4b7a9e21);
    this.careRng = createRng(seed ^ 0x2d6f1c83);
    this.next = this.gap();
  }

  /** People fall ill only while the store is open, and the clock never stops. */
  update(dt: number, isOpen: boolean): void {
    while (this.store.clock >= this.next) {
      if (isOpen) this.strike();
      this.next += this.gap();
    }
    this.attend(dt);
    if (this.farewell && this.store.carPark.ambulance.departed) {
      this.store.notice(this.farewell);
      this.farewell = null;
    }
  }

  /**
   * Somebody is taken ill now: of the given kind, or a customer or a member of staff at random.
   * Returns the patient, or null if nobody of that kind can be, or an ambulance is already here.
   */
  strike(kind?: PatientKind): Patient | null {
    if (this.call) return null;
    const staff =
      kind === undefined ? this.illnessRng() < MEDICAL.staffShare : kind !== PatientKind.Customer;
    const candidates = staff ? this.staffWhoCould(kind) : this.customersWhoCould();
    if (candidates.length === 0) return null;
    const patient = this.takeIll(randomChoice(this.illnessRng, candidates));
    const { store } = this;
    const response = randomRange(this.careRng, ...MEDICAL.response);
    this.call = new AmbulanceCall(patient, store.clock, store.clock + response, this.careRng);
    store.carPark.ambulance.expect(this.call.arrivesAt);
    store.totals.ambulanceCalls++;
    this.callFirstAider(patient);
    return patient;
  }

  /** Customers who are shopping, not queuing or at a till. */
  private customersWhoCould(): Person[] {
    return this.deps
      .customers()
      .filter(
        ({ state }) => state === CustomerState.Browsing || state === CustomerState.WalkingToShelf,
      );
  }

  /** Cashiers at a till with nobody to serve or on a break, and guardians with nothing on. */
  private staffWhoCould(kind?: PatientKind): Person[] {
    const cashiers = this.staffing.cashiers.filter(({ state, checkout }) => {
      const idle =
        state === CashierState.OnTill && !checkout.current && checkout.queue.length === 0;
      return idle || state === CashierState.OnBreak;
    });
    const guardians = this.staffing.guardians.filter((guardian) => guardian.isFree);
    if (kind === PatientKind.Cashier) return cashiers;
    if (kind === PatientKind.Guardian) return guardians;
    return [...cashiers, ...guardians];
  }

  private takeIll(person: Person): Patient {
    const { store } = this;
    const where = whereIs(person.position);
    person.fallIll();
    if (person instanceof Customer) {
      store.totals.customersIll++;
      store.notice(`A customer has collapsed ${where}: ambulance called`);
      this.care = {
        // Whatever they had picked up is left where they were.
        lifted: () => this.pile.drop(person),
        gone: () => {
          this.deps.remove(person);
          return 'a customer';
        },
      };
      const { id, profile, position } = person;
      return { kind: PatientKind.Customer, id, profile, position };
    }
    store.totals.staffIll++;
    const isCashier = person instanceof Cashier;
    const onBreak = isCashier && person.position.x >= LAYOUT.backRooms.wallX;
    const place = isCashier ? `at lane ${person.checkout.lane + 1}` : where;
    const role = isCashier ? 'cashier' : 'guardian';
    store.notice(`A ${role} has collapsed ${onBreak ? 'on a break' : place}: ambulance called`);
    this.care = {
      lifted: () => {},
      gone: () => {
        if (person instanceof Cashier) person.state = CashierState.OffSick;
        else person.state = GuardianState.OffSick;
        return `a ${role}`;
      },
    };
    return {
      kind: isCashier ? PatientKind.Cashier : PatientKind.Guardian,
      id: (isCashier ? PATIENT_IDS.cashier : PATIENT_IDS.guardian) + person.id,
      profile: null,
      position: person.position,
    };
  }

  /** The nearest guardian with nothing on goes to help, if there is one. */
  private callFirstAider(patient: Patient): void {
    const { x, y } = patient.position;
    const distance = ({ position }: Guardian): number => Math.hypot(position.x - x, position.y - y);
    const free = this.staffing.guardians
      .filter((guardian) => guardian.isFree)
      .sort((a, b) => distance(a) - distance(b));
    this.firstAider = free[0] ?? null;
    if (!this.firstAider) return;
    // The paramedics take the two nearest spots when they come.
    const spots = spotsAround(this.store.map, patient.position);
    const spot = spots[Math.min(2, spots.length - 1)];
    this.firstAider.giveFirstAid(spot, patient.position, this.store.map);
  }

  private gap(): number {
    return randomExponential(this.illnessRng, 3600 / MEDICAL.perHour);
  }

  private attend(dt: number): void {
    const { call, store } = this;
    if (!call) return;
    if (this.firstAider) store.totals.firstAidSeconds += dt;
    const before = call.state;
    call.update(dt, store.clock, store.map);
    if (call.state === before) return;
    switch (call.state) {
      case AmbulanceState.Entering:
        store.totals.ambulancesArrived++;
        store.totals.responseSeconds += store.clock - call.calledAt;
        store.notice('Ambulance has arrived');
        break;
      case AmbulanceState.Treating:
        this.firstAider?.endFirstAid();
        this.firstAider = null;
        break;
      case AmbulanceState.CarryingOut:
        this.care.lifted();
        break;
      case AmbulanceState.Gone: {
        const { id, profile } = call.patient;
        store.carPark.ambulance.leave([{ id, profile }]);
        this.farewell = `Ambulance has left with ${this.care.gone()}`;
        this.call = null;
        break;
      }
    }
  }
}
