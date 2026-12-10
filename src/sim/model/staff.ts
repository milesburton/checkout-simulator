/** What each kind of staff can be doing. */

/** What guardians do when nobody has called for them. */
export enum GuardianJob {
  Walking = 'Checking on people',
  Cleaning = 'Cleaning a self-checkout',
  Helping = 'Helping somebody find something',
  Tidying = 'Tidying a shelf',
}

export enum GuardianState {
  Patrolling = 'Patrolling',
  Responding = 'Responding',
  Assisting = 'Assisting',
  Restocking = 'Restocking',
  HandingOver = 'Sorting out a delivery order',
  CoolingOff = 'Taking a few minutes after a row',
  FirstAid = 'Giving first aid',
  /** Taken ill and waiting for the ambulance, and then gone home for the day. */
  Unwell = 'Taken ill',
  OffSick = 'Off sick',
}

export enum WarehouseState {
  Idle = 'Between jobs',
  Unloading = 'Fetching a pallet from the lorry',
  PuttingAway = 'Putting stock away',
  Reloading = 'Taking empties back to the lorry',
  Mopping = 'Mopping up a spill',
  Cleaning = 'Cleaning',
  MakingUpCage = 'Making up a cage for the shop floor',
  ClearingUp = 'Clearing up shopping left behind',
  Restocking = 'Filling shelves on the shop floor',
}

export enum PalletLoad {
  None,
  Full,
  Frozen,
  Empties,
}

export enum CourierState {
  Arriving = 'Heading for the collection point',
  Waiting = 'Waiting for an order',
  Leaving = 'Leaving',
  Gone = 'Gone',
}

export enum CashierState {
  OnTill = 'Serving',
  /** Finishing the queue before leaving the till. */
  Closing = 'Closing the lane',
  Restocking = 'Restocking',
  GoingOnBreak = 'Going on a break',
  OnBreak = 'On a break',
  Returning = 'Returning to the till',
  /** Taken ill and waiting for the ambulance, and then gone home for the day. */
  Unwell = 'Taken ill',
  OffSick = 'Off sick',
}
