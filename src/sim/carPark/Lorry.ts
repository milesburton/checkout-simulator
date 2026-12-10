import { OUTSIDE } from '../../data';
import { VehicleKind } from '../types';
import { DOCK_BAY, DOCK_Y, NEAR_LANE, ROAD_ENDS, SERVICE_X, bayCentre } from './layout';
import type { Street, Vehicle } from './types';

/** The delivery lorry: along the road, up the service road, and back on to the dock. */
export class Lorry {
  private vehicle: Vehicle | null = null;

  constructor(private readonly street: Street) {}

  /** Sets a lorry off towards the stockroom. It has WAREHOUSE.notice seconds to get there. */
  send(): void {
    const { street } = this;
    const lorry = street.newVehicle(VehicleKind.Lorry);
    Object.assign(lorry, { x: ROAD_ENDS.left, y: NEAR_LANE, bay: DOCK_BAY });
    lorry.legs = [
      { to: { x: SERVICE_X, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
      { to: { x: SERVICE_X, y: DOCK_Y }, speed: OUTSIDE.laneSpeed },
      { to: bayCentre(DOCK_BAY), reverse: true, speed: OUTSIDE.parkingSpeed },
    ];
    this.vehicle = lorry;
    street.vehicles.push(lorry);
  }

  /** Backed on to the dock. Traffic can make it late. */
  get isIn(): boolean {
    return this.vehicle?.legs.length === 0;
  }

  leave(): void {
    const { vehicle } = this;
    if (!vehicle) return;
    vehicle.bay = null;
    vehicle.legs = [
      { to: { x: SERVICE_X, y: DOCK_Y }, speed: OUTSIDE.parkingSpeed },
      { to: { x: SERVICE_X, y: NEAR_LANE }, speed: OUTSIDE.laneSpeed },
      { to: { x: ROAD_ENDS.right, y: NEAR_LANE }, speed: OUTSIDE.roadSpeed },
    ];
    this.vehicle = null;
  }
}
