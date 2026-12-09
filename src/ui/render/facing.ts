import type { Customer } from '../../sim/Customer';
import { CustomerProfile, CustomerState } from '../../sim/types';
import type { Point } from '../../sim/types';
import type { TileMap } from '../../tileMap';

/** Where a customer is drawn, in tiles: nudged off centre so that crowds stay readable. */
export function customerSpot({ id, position }: Customer): Point {
  return {
    x: position.x + 0.5 + (((id * 7) % 7) - 3) / 36,
    y: position.y + 0.5 + (((id * 5) % 7) - 3) / 36,
  };
}

/** Direction somebody standing still should look, or null to keep facing the way they walked. */
export function restingHeading(map: TileMap, customer: Customer): number | null {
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
export function facingTile(map: TileMap, customer: Customer): Point | null {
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
