import {
  MAX_GUARDIANS,
  MAX_INCIDENT_CHANCE,
  MAX_MARSHALS,
  MAX_ORDER_STAFF,
  MAX_SECURITY_GUARDS,
  MAX_SHELF_FILLERS,
} from '../../data';
import { clamp } from '../../utils';
import type { SimConfig } from '../types';

/** Keeps settings in range, whatever the controls or a test asked for. */
export function sanitise(config: SimConfig): SimConfig {
  return {
    customersPerMinute: Math.max(0, config.customersPerMinute),
    selfCheckoutRatio: clamp(config.selfCheckoutRatio, 0, 1),
    guardians: clamp(Math.round(config.guardians), 0, MAX_GUARDIANS),
    shelfFillers: clamp(Math.round(config.shelfFillers), 0, MAX_SHELF_FILLERS),
    orderStaff: clamp(Math.round(config.orderStaff), 0, MAX_ORDER_STAFF),
    marshals: clamp(Math.round(config.marshals), 0, MAX_MARSHALS),
    foodToGo: config.foodToGo,
    receiptGate: config.receiptGate,
    securityGuards: clamp(Math.round(config.securityGuards), 0, MAX_SECURITY_GUARDS),
    deliveriesPerHour: Math.max(0, config.deliveriesPerHour),
    lorriesPerHour: Math.max(0, config.lorriesPerHour),
    weather: config.weather,
    changeableWeather: config.changeableWeather,
    season: config.season,
    event: config.event,
    incidentAt: config.incidentAt === null ? null : clamp(config.incidentAt, 0, 24),
    incidentHours: clamp(config.incidentHours, 0.25, 24),
    incidentChance: clamp(config.incidentChance, 0, MAX_INCIDENT_CHANCE),
    purchaseLimit: config.purchaseLimit,
    fuelLimit: config.fuelLimit,
    opensAt: clamp(Math.round(config.opensAt), 0, 23),
    closesAt: clamp(Math.round(config.closesAt), Math.round(config.opensAt) + 1, 24),
    seed: config.seed,
  };
}
