import type { LedgerEntry } from './types';

const KEY = 'checkout-sim:ledger';
const MAX_ENTRIES = 50;

export function loadLedger(): LedgerEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LedgerEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveLedger(entries: LedgerEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)));
  } catch {
    // localStorage quota exceeded — silently drop
  }
}

export function appendEntry(entry: LedgerEntry): LedgerEntry[] {
  const entries = loadLedger();
  entries.push(entry);
  saveLedger(entries);
  return entries;
}

export function clearLedger(): void {
  localStorage.removeItem(KEY);
}
