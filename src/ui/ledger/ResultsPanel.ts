import { pounds } from '../panel/format';
import { appendEntry, clearLedger, loadLedger } from './store';
import type { LedgerEntry } from './types';

type SortKey = keyof LedgerEntry;
type SortDir = 'asc' | 'desc';

interface Col {
  key: SortKey;
  label: string;
  fmt: (e: LedgerEntry) => string;
  numeric: boolean;
}

const COLS: Col[] = [
  { key: 'scenario',           label: 'Scenario',   fmt: (e) => e.scenario,                                        numeric: false },
  { key: 'netProfit',          label: 'Profit',      fmt: (e) => pounds.format(e.netProfit),                        numeric: true  },
  { key: 'margin',             label: 'Margin',      fmt: (e) => `${(e.margin * 100).toFixed(1)}%`,                 numeric: true  },
  { key: 'customersServed',    label: 'Served',      fmt: (e) => e.customersServed.toLocaleString('en-GB'),         numeric: true  },
  { key: 'customersAbandoned', label: 'Abandoned',   fmt: (e) => e.customersAbandoned.toLocaleString('en-GB'),      numeric: true  },
  { key: 'avgQueueSeconds',    label: 'Avg queue',   fmt: (e) => `${Math.round(e.avgQueueSeconds / 60)}m`,          numeric: true  },
  { key: 'wontReturn',         label: "Won't return",fmt: (e) => e.wontReturn.toLocaleString('en-GB'),              numeric: true  },
  { key: 'incidentCount',      label: 'Incidents',   fmt: (e) => String(e.incidentCount),                           numeric: true  },
];

function el<T extends HTMLElement>(tag: string, cls?: string): T {
  const e = document.createElement(tag) as T;
  if (cls) e.className = cls;
  return e;
}

/** Sortable table of completed runs, persisted in localStorage. */
export class ResultsPanel {
  private entries: LedgerEntry[] = loadLedger();
  private sortKey: SortKey = 'at';
  private sortDir: SortDir = 'desc';

  readonly section = el<HTMLElement>('section', 'results-panel');

  constructor() {
    this.render();
  }

  /** Record a new run and re-render. Called from UI on the finished event. */
  record(entry: LedgerEntry): void {
    this.entries = appendEntry(entry);
    this.render();
  }

  private sort(entries: LedgerEntry[]): LedgerEntry[] {
    const { sortKey, sortDir } = this;
    return [...entries].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp = typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }

  private setSort(key: SortKey): void {
    if (this.sortKey === key) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortKey = key;
      this.sortDir = key === 'at' ? 'desc' : 'desc';
    }
    this.render();
  }

  private render(): void {
    this.section.innerHTML = '';

    const h2 = el<HTMLHeadingElement>('h2');
    h2.textContent = 'Results';
    this.section.append(h2);

    if (this.entries.length === 0) {
      const empty = el<HTMLParagraphElement>('p', 'results-empty');
      empty.textContent = 'No completed runs yet. Finish a simulation to see results here.';
      this.section.append(empty);
      return;
    }

    const sorted = this.sort(this.entries);
    const profits = this.entries.map((e) => e.netProfit);
    const best = Math.max(...profits);
    const worst = Math.min(...profits);

    const wrapper = el<HTMLDivElement>('div', 'results-scroll');
    const table = el<HTMLTableElement>('table', 'results-table');

    // Header
    const thead = document.createElement('thead');
    const hrow = document.createElement('tr');
    for (const col of COLS) {
      const th = document.createElement('th');
      th.textContent = col.label;
      th.setAttribute('aria-sort', this.sortKey === col.key
        ? (this.sortDir === 'asc' ? 'ascending' : 'descending')
        : 'none');
      if (col.numeric) th.className = 'num';
      th.addEventListener('click', () => this.setSort(col.key));
      if (this.sortKey === col.key) {
        th.dataset.sorted = this.sortDir;
      }
      hrow.append(th);
    }
    thead.append(hrow);
    table.append(thead);

    // Body
    const tbody = document.createElement('tbody');
    for (const entry of sorted) {
      const tr = document.createElement('tr');
      if (profits.length > 1 && entry.netProfit === best) tr.className = 'results-best';
      else if (profits.length > 1 && entry.netProfit === worst) tr.className = 'results-worst';
      for (const col of COLS) {
        const td = document.createElement('td');
        td.textContent = col.fmt(entry);
        if (col.numeric) td.className = 'num';
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(tbody);
    wrapper.append(table);
    this.section.append(wrapper);

    const footer = el<HTMLDivElement>('div', 'results-footer');
    const summary = el<HTMLParagraphElement>('p', 'results-summary');
    summary.textContent = `${this.entries.length} run${this.entries.length === 1 ? '' : 's'} recorded`;
    const clearBtn = el<HTMLButtonElement>('button', 'results-clear');
    clearBtn.type = 'button';
    clearBtn.textContent = 'Clear all';
    clearBtn.addEventListener('click', () => {
      clearLedger();
      this.entries = [];
      this.render();
    });
    footer.append(summary, clearBtn);
    this.section.append(footer);
  }
}
