import type { StoreStats } from '../../sim/types';
import { duration, pounds, poundsAndPence } from './format';

function el<T extends HTMLElement>(tag: string, cls?: string): T {
  const e = document.createElement(tag) as T;
  if (cls) e.className = cls;
  return e;
}

function row(label: string, value: string, highlight = false): HTMLElement {
  const div = el<HTMLElement>('div', `summary-row${highlight ? ' highlight' : ''}`);
  const dt = el<HTMLElement>('span', 'summary-label');
  dt.textContent = label;
  const dd = el<HTMLElement>('span', 'summary-value');
  dd.textContent = value;
  div.append(dt, dd);
  return div;
}

/** Slide-up overlay shown when the day ends, with a "Start new day" button. */
export class DaySummary {
  private readonly overlay = el<HTMLElement>('aside', 'day-summary');

  constructor(
    private readonly container: HTMLElement,
    private readonly onReset: () => void,
  ) {}

  show(stats: StoreStats): void {
    this.overlay.innerHTML = '';

    const margin = stats.totalRevenue > 0 ? (stats.netProfit / stats.totalRevenue) * 100 : 0;
    const profitable = stats.netProfit >= 0;

    const header = el<HTMLElement>('div', 'summary-header');
    const title = el<HTMLHeadingElement>('h2');
    title.textContent = 'Day complete';
    header.append(title);

    const profit = el<HTMLElement>('div', `summary-profit${profitable ? '' : ' loss'}`);
    profit.textContent = `${profitable ? '+' : ''}${pounds.format(stats.netProfit)}`;

    const sub = el<HTMLElement>('p', 'summary-margin');
    sub.textContent = `${margin.toFixed(1)}% net margin on ${pounds.format(stats.totalRevenue)} revenue`;
    header.append(profit, sub);

    const grid = el<HTMLElement>('div', 'summary-grid');

    const servedPct = stats.totalCustomers > 0
      ? ((stats.customersServed / stats.totalCustomers) * 100).toFixed(0)
      : '0';
    grid.append(
      row('Customers served', `${stats.customersServed.toLocaleString('en-GB')} (${servedPct}%)`),
      row('Gave up and left', stats.customersAbandoned.toLocaleString('en-GB'), stats.customersAbandoned > 100),
      row('Will not come back', `${stats.mood.wontReturn.toLocaleString('en-GB')} (${stats.mood.leaving !== null ? `avg mood ${Math.round(stats.mood.leaving)}` : '–'})`),
      row('Average queue', duration(stats.avgQueueSeconds)),
      row('Sales lost to walk-outs', pounds.format(stats.walkOuts.value), stats.walkOuts.value > 1000),
      row('Future sales at risk', pounds.format(stats.walkOuts.futureSpendLost)),
    );

    const costs = el<HTMLElement>('div', 'summary-grid');
    costs.append(
      row('Goods cost', pounds.format(stats.totalGoodsCost)),
      row('Labour', pounds.format(stats.totalLaborCost)),
      row('Overheads', pounds.format(stats.totalOverheads)),
      row('Shrinkage', poundsAndPence.format(stats.totalShrinkage)),
      row('Promotions (net store cost)', poundsAndPence.format(stats.totalPromoDiscount - stats.totalPromoSupplierFunded)),
    );

    const incSection = el<HTMLElement>('div', 'summary-incidents');
    if (stats.incidents.log.length > 0) {
      const h = el<HTMLElement>('h3');
      h.textContent = 'Incidents';
      incSection.append(h);
      for (const spell of stats.incidents.log) {
        const p = el<HTMLElement>('p', 'summary-incident');
        p.textContent = `${spell.kind} — ${Math.round((spell.to - spell.from) / 60)} min`;
        incSection.append(p);
      }
      if (stats.incidents.writtenOffCost > 0) {
        incSection.append(row('Stock written off', pounds.format(stats.incidents.writtenOffCost), true));
      }
    }

    const btn = el<HTMLButtonElement>('button', 'summary-reset');
    btn.type = 'button';
    btn.textContent = 'Start new day';
    btn.addEventListener('click', () => {
      this.overlay.classList.remove('visible');
      this.onReset();
    });

    this.overlay.append(header, grid, costs, incSection, btn);
    this.container.append(this.overlay);
    requestAnimationFrame(() => this.overlay.classList.add('visible'));
  }
}
