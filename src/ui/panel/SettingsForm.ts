import { EVENT_INCIDENTS, LANE_COUNT, MAX_SPEED, SCENARIOS } from '../../data';
import { conditionsFor } from '../../sim/conditions';
import { clockFace } from '../../sim/day';
import type { Store } from '../../sim/Store';
import { Season, StoreEvent, Weather } from '../../sim/types';
import type { SimConfig } from '../../sim/types';
import { element, setText } from './format';

/** Hours of the day that an incident chosen as the event can start at. */
const INCIDENT_STARTS = Array.from({ length: 17 }, (_, index) => index + 6);

const INCIDENT_LENGTHS: readonly (readonly [number, string])[] = [
  [0.5, '30 minutes'],
  [1, '1 hour'],
  [2, '2 hours'],
  [3, '3 hours'],
  [4, '4 hours'],
  [6, '6 hours'],
  [24, 'The rest of the day'],
];

/** What each number of traffic marshals does. */
const MARSHAL_TEXT = ['None: the sign only', '1, at the turning', '2, and one in the lanes'];

/** The settings form: what it says, and whether a reset is needed to apply it. */
export class SettingsForm {
  readonly form = element('controls', HTMLFormElement);
  readonly inputs = {
    customersPerMinute: element('customers-per-minute', HTMLInputElement),
    selfCheckoutRatio: element('self-ratio', HTMLInputElement),
    guardians: element('guardians', HTMLInputElement),
    shelfFillers: element('shelf-fillers', HTMLInputElement),
    orderStaff: element('order-staff', HTMLInputElement),
    marshals: element('marshals', HTMLInputElement),
    opensAt: element('opens-at', HTMLInputElement),
    closesAt: element('closes-at', HTMLInputElement),
    securityGuards: element('security', HTMLInputElement),
    foodToGo: element('food-to-go', HTMLInputElement),
    receiptGate: element('receipt-gate', HTMLInputElement),
    purchaseLimit: element('purchase-limit', HTMLInputElement),
    fuelLimit: element('fuel-limit', HTMLInputElement),
    changeableWeather: element('changeable-weather', HTMLInputElement),
    incidentChance: element('incident-chance', HTMLInputElement),
    deliveriesPerHour: element('deliveries', HTMLInputElement),
    lorriesPerHour: element('lorries', HTMLInputElement),
    speed: element('speed', HTMLInputElement),
    zoom: element('zoom', HTMLInputElement),
  };
  readonly choices = {
    scenario: element('scenario', HTMLSelectElement),
    weather: element('weather', HTMLSelectElement),
    season: element('season', HTMLSelectElement),
    event: element('event', HTMLSelectElement),
    incidentAt: element('incident-at', HTMLSelectElement),
    incidentHours: element('incident-hours', HTMLSelectElement),
  };
  private readonly pending = element('pending', HTMLParagraphElement);
  private readonly incidentSettings = element('incident-settings', HTMLDivElement);

  constructor(
    private readonly store: Store,
    speed: number,
  ) {
    const { config } = store;
    const { inputs } = this;
    inputs.customersPerMinute.value = String(config.customersPerMinute);
    inputs.selfCheckoutRatio.value = String(config.selfCheckoutRatio);
    inputs.guardians.value = String(config.guardians);
    inputs.shelfFillers.value = String(config.shelfFillers);
    inputs.orderStaff.value = String(config.orderStaff);
    inputs.marshals.value = String(config.marshals);
    inputs.opensAt.value = String(config.opensAt);
    inputs.closesAt.value = String(config.closesAt);
    inputs.securityGuards.value = String(config.securityGuards);
    inputs.foodToGo.checked = config.foodToGo;
    inputs.receiptGate.checked = config.receiptGate;
    inputs.purchaseLimit.checked = config.purchaseLimit;
    inputs.fuelLimit.checked = config.fuelLimit;
    inputs.changeableWeather.checked = config.changeableWeather;
    inputs.deliveriesPerHour.value = String(config.deliveriesPerHour);
    inputs.lorriesPerHour.value = String(config.lorriesPerHour);
    this.choices.weather.append(...Object.values(Weather).map((each) => new Option(each)));
    this.choices.season.append(...Object.values(Season).map((each) => new Option(each)));
    this.choices.event.append(...Object.values(StoreEvent).map((each) => new Option(each)));
    this.choices.event.value = config.event;
    this.choices.incidentAt.append(
      new Option('At a random time', ''),
      ...INCIDENT_STARTS.map((hour) => new Option(clockFace(hour * 3600), String(hour))),
    );
    this.choices.incidentAt.value = config.incidentAt === null ? '' : String(config.incidentAt);
    this.choices.incidentHours.append(
      ...INCIDENT_LENGTHS.map(([hours, text]) => new Option(text, String(hours))),
    );
    this.choices.incidentHours.value = String(config.incidentHours);
    inputs.incidentChance.value = String(Math.round(config.incidentChance * 100));
    this.choices.weather.value = config.weather;
    this.choices.season.value = config.season;
    inputs.speed.max = String(MAX_SPEED);
    inputs.speed.value = String(speed);

    this.choices.scenario.append(
      ...SCENARIOS.map((s, i) => {
        const opt = new Option(s.name, String(i));
        opt.title = s.description;
        return opt;
      }),
    );
    this.choices.scenario.addEventListener('change', () => {
      const index = Number(this.choices.scenario.value);
      if (!Number.isFinite(index)) return;
      this.applyScenario(index);
    });
    this.form.addEventListener('input', (event) => {
      if (event.target !== this.choices.scenario) {
        this.choices.scenario.value = '';
      }
    });
  }

  private applyScenario(index: number): void {
    const scenario = SCENARIOS[index];
    if (!scenario) return;
    const c = scenario.config;
    const { inputs, choices } = this;
    inputs.customersPerMinute.value = String(c.customersPerMinute);
    inputs.selfCheckoutRatio.value = String(c.selfCheckoutRatio);
    inputs.guardians.value = String(c.guardians);
    inputs.shelfFillers.value = String(c.shelfFillers);
    inputs.orderStaff.value = String(c.orderStaff);
    inputs.marshals.value = String(c.marshals);
    inputs.securityGuards.value = String(c.securityGuards);
    inputs.foodToGo.checked = c.foodToGo;
    inputs.receiptGate.checked = c.receiptGate;
    inputs.purchaseLimit.checked = c.purchaseLimit;
    inputs.fuelLimit.checked = c.fuelLimit;
    inputs.changeableWeather.checked = c.changeableWeather;
    inputs.deliveriesPerHour.value = String(c.deliveriesPerHour);
    inputs.lorriesPerHour.value = String(c.lorriesPerHour);
    inputs.opensAt.value = String(c.opensAt);
    inputs.closesAt.value = String(c.closesAt);
    inputs.incidentChance.value = String(Math.round(c.incidentChance * 100));
    choices.weather.value = c.weather;
    choices.season.value = c.season;
    choices.event.value = c.event;
    choices.incidentAt.value = c.incidentAt === null ? '' : String(c.incidentAt);
    choices.incidentHours.value = String(c.incidentHours);
    // Trigger a show() refresh so slider labels and pending notice update
    this.form.dispatchEvent(new Event('input', { bubbles: false }));
    choices.scenario.value = String(index);
  }

  /** The settings as the form has them now. */
  read(): Omit<SimConfig, 'seed'> {
    return {
      customersPerMinute: this.inputs.customersPerMinute.valueAsNumber,
      selfCheckoutRatio: this.inputs.selfCheckoutRatio.valueAsNumber,
      guardians: this.inputs.guardians.valueAsNumber,
      shelfFillers: this.inputs.shelfFillers.valueAsNumber,
      orderStaff: this.inputs.orderStaff.valueAsNumber,
      marshals: this.inputs.marshals.valueAsNumber,
      securityGuards: this.inputs.securityGuards.valueAsNumber,
      foodToGo: this.inputs.foodToGo.checked,
      receiptGate: this.inputs.receiptGate.checked,
      purchaseLimit: this.inputs.purchaseLimit.checked,
      fuelLimit: this.inputs.fuelLimit.checked,
      deliveriesPerHour: this.inputs.deliveriesPerHour.valueAsNumber,
      lorriesPerHour: this.inputs.lorriesPerHour.valueAsNumber,
      weather: this.choices.weather.value as Weather,
      changeableWeather: this.inputs.changeableWeather.checked,
      season: this.choices.season.value as Season,
      event: this.choices.event.value as StoreEvent,
      incidentAt:
        this.choices.incidentAt.value === '' ? null : Number(this.choices.incidentAt.value),
      incidentHours: Number(this.choices.incidentHours.value),
      incidentChance: this.inputs.incidentChance.valueAsNumber / 100,
      opensAt: this.inputs.opensAt.valueAsNumber,
      closesAt: this.inputs.closesAt.valueAsNumber,
    };
  }

  /** Refreshes the numbers beside the sliders, and says when a reset is needed to apply them. */
  show(speed: number): void {
    const next = this.read();
    const selfLanes = Math.round(next.selfCheckoutRatio * LANE_COUNT);
    const show = (input: HTMLInputElement, text: string): void => {
      setText(element(`${input.id}-value`, HTMLOutputElement), text);
    };
    const { config } = this.store;
    const isCurrent = (['weather', 'season', 'event', 'changeableWeather'] as const).every(
      (key) => next[key] === config[key],
    );
    const weather = isCurrent ? this.store.weather.now : next.weather;
    const actual = next.customersPerMinute * conditionsFor({ ...next, weather }).arrivals;
    const usual = String(next.customersPerMinute);
    const isUsual = actual === next.customersPerMinute;
    show(this.inputs.customersPerMinute, isUsual ? usual : `${usual}, now ${actual.toFixed(1)}`);
    show(this.inputs.deliveriesPerHour, String(next.deliveriesPerHour));
    show(this.inputs.lorriesPerHour, String(next.lorriesPerHour));
    show(this.inputs.selfCheckoutRatio, `${selfLanes} of ${LANE_COUNT} lanes`);
    show(this.inputs.guardians, String(next.guardians));
    show(this.inputs.shelfFillers, String(next.shelfFillers));
    show(
      this.inputs.orderStaff,
      next.orderStaff === 0 ? 'None: guardians hand over' : String(next.orderStaff),
    );
    show(this.inputs.marshals, MARSHAL_TEXT[next.marshals] ?? String(next.marshals));
    show(this.inputs.securityGuards, String(next.securityGuards));
    const chance = Math.round(next.incidentChance * 100);
    show(this.inputs.incidentChance, chance === 0 ? 'Never' : `${chance}% of days`);
    show(this.inputs.opensAt, clockFace(next.opensAt * 3600));
    show(this.inputs.closesAt, clockFace(next.closesAt * 3600));
    show(this.inputs.speed, speed === 1 ? 'Real time' : `${speed}×`);
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === speed));
    }
    show(this.inputs.zoom, `${Number(this.inputs.zoom.value).toFixed(2)}×`);

    this.incidentSettings.hidden = EVENT_INCIDENTS[next.event] === undefined;

    const changed = (Object.keys(next) as (keyof typeof next)[]).some(
      (key) => next[key] !== config[key],
    );
    setText(this.pending, changed ? 'Press Reset to apply these changes.' : '');
  }
}
