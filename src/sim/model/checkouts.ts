/** Checkouts, scanning, and the reasons a checkout needs help. */

export enum CheckoutKind {
  Self = 'self',
  Manned = 'manned',
}

export enum CheckoutPhase {
  Idle = 'idle',
  Scanning = 'scanning',
  Help = 'help',
  Paying = 'paying',
}

export enum ScanOutcome {
  Ok = 'ok',
  /** Bagging-area error: the lane locks until somebody clears it. */
  MisBag = 'mis-bag',
  /** Item not scanned, but the machine noticed. The lane locks; the item is then paid for. */
  ForgottenCaught = 'forgotten-scan-caught',
  /** Item not scanned and nobody noticed. This is shrinkage. */
  ForgottenMissed = 'forgotten-scan-missed',
}

export enum HelpReason {
  MisBag = 'mis-bag',
  ForgottenScan = 'forgotten scan',
  AgeCheck = 'age check',
  /** Somebody thinks they have not paid for everything. Needs security as well. */
  Suspicion = 'suspected theft',
  /** The scanner, screen or bagging area is out of reach from a wheelchair or a scooter. */
  Reach = 'out of reach',
}
