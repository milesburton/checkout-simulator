import { CustomerProfile } from '../../sim/types';
import { PROFILE_COLOURS, STAFF_COLOURS } from '../Renderer';
import { element } from './format';

/** The key to who is who, by colour. */
export function buildLegend(): void {
  const entries = [
    ...Object.values(CustomerProfile).map((name) => [name, PROFILE_COLOURS[name]] as const),
    ['Guardian', STAFF_COLOURS.guardian] as const,
    ['Cashier', STAFF_COLOURS.cashier] as const,
    ['Security', STAFF_COLOURS.security] as const,
    ['Police', STAFF_COLOURS.police] as const,
    ['Paramedic', STAFF_COLOURS.medic] as const,
    ['Warehouse', STAFF_COLOURS.warehouse] as const,
    ['Online orders', STAFF_COLOURS.orders] as const,
    ['Traffic marshal', STAFF_COLOURS.marshal] as const,
    ['Courier', STAFF_COLOURS.courier] as const,
    ['Thief', STAFF_COLOURS.thief] as const,
  ];
  const legend = element('legend', HTMLUListElement);
  for (const [name, colour] of entries) {
    const swatch = document.createElement('i');
    swatch.style.background = colour;
    const row = document.createElement('li');
    row.append(swatch, name);
    legend.append(row);
  }
}
