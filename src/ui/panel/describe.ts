import type { Checkout } from '../../sim/Checkout';
import type { Store } from '../../sim/Store';
import { grievance, thoughtFor } from '../../sim/thoughts';
import { CashierState, GuardianState } from '../../sim/types';
import type { Point, Viewport } from '../../sim/types';
import { project, screenToWorld } from '../../utils';
import { PERSON_HEIGHT } from '../peopleArt';
import { LANE_NAMES, customerSpot } from '../Renderer';
import { duration, pounds, poundsAndPence } from './format';

function laneState({ help, staffed, accepting, current }: Checkout): string {
  if (help) return `Locked: ${help.reason}`;
  if (!staffed) return 'Closed';
  if (!accepting) return 'Closing';
  return current ? 'Serving' : 'Free';
}

/** Text for whatever is under the pointer: a person first, then a checkout. */
export function describe(store: Store, viewport: Viewport, screen: Point): string | null {
  const world = screenToWorld(screen, store.camera, viewport);
  /** Whether the pointer is on somebody standing at this spot. People are tall and thin. */
  const onPerson = (spot: Point): boolean => {
    const middle = project(spot.x, spot.y, PERSON_HEIGHT / 2);
    return Math.abs(middle.x - world.x) < 10 && Math.abs(middle.y - world.y) < 21;
  };

  // Of several people under the pointer, the nearest to the viewer is the one on top.
  const customer = store.customers
    .filter((each) => onPerson(customerSpot(each)))
    .sort((a, b) => b.position.x + b.position.y - a.position.x - a.position.y)[0];
  if (customer) {
    const help = customer.checkout?.current === customer ? customer.checkout.help : null;
    const value = customer.basket.reduce((sum, item) => sum + item.price, 0);
    return [
      `${customer.profile} customer #${customer.id}`,
      customer.rowing > 0 ? `Arguing: “${grievance(customer)}”` : customer.state,
      help ? `“${thoughtFor(help.reason, store.clock - help.raisedAt).text}”` : '',
      `${customer.basket.length} items, ${poundsAndPence.format(value)}`,
      `Walks at ${customer.speed.toFixed(1)} m/s`,
      customer.hasAgeRestrictedItems ? 'Needs an age check' : '',
      `In store for ${duration(store.clock - customer.enteredAt)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const isHere = ({ position }: { position: Point }): boolean =>
    onPerson({ x: position.x + 0.5, y: position.y + 0.5 });
  const { call } = store.medical;
  if (call?.medics.some(isHere)) return `Paramedic\n${call.state}`;
  const cashier = store.cashiers.find(
    (each) => each.state !== CashierState.OffSick && isHere(each),
  );
  if (cashier) {
    const { checkout, state } = cashier;
    const idle = state === CashierState.OnTill && !checkout.current;
    return `Cashier, lane ${checkout.lane + 1}\n${idle ? 'Cleaning the till' : state}`;
  }
  const guard = store.securityGuards.find(isHere);
  if (guard) return `Security guard ${guard.id + 1}\n${guard.state}`;
  const { police } = store;
  if (police?.officers.some(isHere)) return `Police officer\n${police.state}`;
  const courier = store.couriers.find(isHere);
  if (courier) {
    const value = poundsAndPence.format(courier.orderValue);
    return `Courier (${courier.vehicle.toLowerCase()})\n${courier.state}\n${courier.order.length} items, ${value}`;
  }
  const worker = store.warehouseWorkers.find(isHere);
  if (worker) {
    const role = worker.onShopFloor ? 'Shelf filler' : 'Warehouse worker';
    return `${role} ${worker.id + 1}\n${worker.state}`;
  }
  const member = store.orderStaff.find(isHere);
  if (member) {
    const role = member.onDesk ? 'Collection desk' : `Order picker ${member.id}`;
    const order = member.order ?? member.courier?.ticket;
    const detail = order
      ? `\nOrder ${-order.id}: ${member.load} of ${order.items.length} items`
      : '';
    return `${role}\n${member.state}${detail}`;
  }
  const marshal = store.carPark.turning.marshals.staff.find(({ position }) => onPerson(position));
  if (marshal) return `Traffic marshal, ${marshal.post.toLowerCase()}\n${marshal.doing}`;
  const thief = store.thieves.find(isHere);
  if (thief) {
    return `${thief.kind}\n${thief.state}\n${thief.items} items, ${pounds.format(thief.haul)} at cost`;
  }
  const guardian = store.guardians.find(
    (each) => each.state !== GuardianState.OffSick && isHere(each),
  );
  if (guardian) {
    const { job, state } = guardian;
    const doing = state === GuardianState.Patrolling ? job : state;
    return `Guardian ${guardian.id + 1}\n${doing}\n${guardian.interventions} call-outs`;
  }

  const checkout = store.checkouts.find(({ spot }) => {
    const middle = project(spot.machine.x + 0.5, spot.machine.y + 0.5, 16);
    return Math.hypot(middle.x - world.x, middle.y - world.y) < 20;
  });
  if (!checkout) return null;
  return [
    `${LANE_NAMES[checkout.kind]}, lane ${checkout.lane + 1}`,
    laneState(checkout),
    `${checkout.queue.length} in queue`,
  ].join('\n');
}
