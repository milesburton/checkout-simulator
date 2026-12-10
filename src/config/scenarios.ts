import { Season, StoreEvent, Weather } from '../sim/types';
import type { SimConfig } from '../sim/types';

export interface Scenario {
  name: string;
  description: string;
  config: Omit<SimConfig, 'seed'>;
}

/** Shared baseline — normal trading day, no incidents. */
const BASE: Omit<SimConfig, 'seed'> = {
  customersPerMinute: 10,
  selfCheckoutRatio: 0.5,
  guardians: 1,
  shelfFillers: 2,
  orderStaff: 2,
  marshals: 0,
  foodToGo: true,
  receiptGate: true,
  securityGuards: 1,
  deliveriesPerHour: 12,
  lorriesPerHour: 2,
  weather: Weather.Fine,
  changeableWeather: false,
  season: Season.Normal,
  event: StoreEvent.None,
  incidentAt: null,
  incidentHours: 2,
  incidentChance: 0,
  purchaseLimit: false,
  fuelLimit: false,
  opensAt: 7,
  closesAt: 22,
};

export const SCENARIOS: readonly Scenario[] = [
  {
    name: 'All manned tills',
    description: 'Every lane is staffed. High labour cost, low self-checkout friction.',
    config: { ...BASE, selfCheckoutRatio: 0, guardians: 0, receiptGate: false },
  },
  {
    name: 'Half self-service — 3 guardians',
    description: 'Balanced mix with enough guardians to keep self-checkout flowing.',
    config: { ...BASE, selfCheckoutRatio: 0.5, guardians: 3 },
  },
  {
    name: 'Half self-service — 1 guardian',
    description: 'Standard default. One guardian spreads thin at busy periods.',
    config: { ...BASE, selfCheckoutRatio: 0.5, guardians: 1 },
  },
  {
    name: 'All self-service — 3 guardians',
    description: 'Maximum automation with adequate oversight. Tests whether self-checkout can be profitable.',
    config: { ...BASE, selfCheckoutRatio: 1, guardians: 3, receiptGate: true },
  },
  {
    name: 'All self-service — 1 guardian',
    description: 'Minimum staffing. Queue times surge and shrinkage rises.',
    config: { ...BASE, selfCheckoutRatio: 1, guardians: 1, receiptGate: true },
  },
  {
    name: 'Christmas rush',
    description: 'Peak trading: heavy footfall, Christmas stock, changeable winter weather.',
    config: {
      ...BASE,
      customersPerMinute: 14,
      selfCheckoutRatio: 0.5,
      guardians: 2,
      shelfFillers: 3,
      season: Season.Christmas,
      weather: Weather.Cold,
      changeableWeather: true,
    },
  },
  {
    name: 'Power cut — 2 hours',
    description: 'A planned power cut mid-morning. Frozen and chilled food at risk.',
    config: {
      ...BASE,
      event: StoreEvent.PowerCut,
      incidentAt: 10,
      incidentHours: 2,
    },
  },
  {
    name: 'Cyber attack — all day',
    description: 'Systems go down at opening. No lorries, no app orders all day.',
    config: {
      ...BASE,
      event: StoreEvent.CyberAttack,
      incidentAt: 7,
      incidentHours: 15,
    },
  },
  {
    name: 'Card outage — lunchtime',
    description: 'Card payments fail during the busiest hour. Cash only.',
    config: {
      ...BASE,
      event: StoreEvent.CardOutage,
      incidentAt: 12,
      incidentHours: 1,
    },
  },
  {
    name: 'Petrol crisis',
    description: 'Fuel panic buying. Forecourt queues spill onto the road.',
    config: {
      ...BASE,
      event: StoreEvent.PetrolCrisis,
      marshals: 2,
      fuelLimit: true,
    },
  },
  {
    name: 'Lean staffing — high traffic',
    description: 'Busy store, minimum staff. Stress-tests queue tolerance and mood.',
    config: {
      ...BASE,
      customersPerMinute: 13,
      selfCheckoutRatio: 0.7,
      guardians: 1,
      shelfFillers: 1,
      orderStaff: 1,
      securityGuards: 0,
    },
  },
  {
    name: 'Security focus',
    description: 'Receipt gate, security guards, and a purchase limit. Measures shrinkage vs. friction.',
    config: {
      ...BASE,
      receiptGate: true,
      securityGuards: 2,
      purchaseLimit: true,
      selfCheckoutRatio: 0.5,
      guardians: 2,
    },
  },
];
