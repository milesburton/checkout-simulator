/** One completed simulation run saved to the ledger. */
export interface LedgerEntry {
  /** ISO timestamp when the run finished. */
  at: string;
  /** Name of the preset scenario, or "Custom" if the user edited the form. */
  scenario: string;
  seed: number;
  /** Simulated seconds the store traded. */
  clockSeconds: number;
  netProfit: number;
  totalRevenue: number;
  /** Net profit / total revenue, 0–1. */
  margin: number;
  customersServed: number;
  customersAbandoned: number;
  avgQueueSeconds: number;
  wontReturn: number;
  walkOutValue: number;
  incidentCount: number;
  writtenOffCost: number;
}
