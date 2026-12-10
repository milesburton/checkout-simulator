/** Shared interfaces and enums, grouped by subject in model/. No runtime logic beyond the enums themselves. */

export type { Camera, Point, Viewport } from './model/geometry';
export { Category, TileType } from './model/floor';
export type { CatalogItem, LaneSpot } from './model/floor';
export { CustomerProfile, CustomerState, Mobility, WalkOut } from './model/customers';
export type { CustomerMetrics, MobilitySpec, ProfileSpec } from './model/customers';
export { CheckoutKind, CheckoutPhase, HelpReason, ScanOutcome } from './model/checkouts';
export {
  CashierState,
  CourierState,
  GuardianJob,
  GuardianState,
  PalletLoad,
  WarehouseState,
} from './model/staff';
export { PoliceState, SecurityState, ThiefKind, ThiefState } from './model/security';
export { AmbulanceState, PatientKind } from './model/medical';
export { VehicleKind } from './model/outside';
export { DayPhase, Season, StoreEvent, Weather } from './model/conditions';
export type { Effects, Sky } from './model/conditions';
export type { SimConfig } from './model/config';
export { Incident } from './model/incidents';
export type { IncidentStats, IncidentSpell } from './model/incidents';
export type {
  AccessStats,
  DayStats,
  DeliveryStats,
  FuelStats,
  LaneStats,
  MedicalStats,
  MoodStats,
  SecurityStats,
  StaffStats,
  StoreStats,
  TemperStats,
  TrafficStats,
  WageStats,
  WalkOutStats,
} from './model/stats';
export type { SimEvents } from './model/events';
