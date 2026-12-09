/** Thieves, security guards and the police. */

export enum SecurityState {
  Patrolling = 'Patrolling',
  Pursuing = 'Heading off a thief',
  Detaining = 'Holding a thief for the police',
  Attending = 'Dealing with a suspect',
}

export enum PoliceState {
  OnTheWay = 'On the way',
  Entering = 'Attending a theft',
  Questioning = 'Taking a statement',
  Leaving = 'Taking a thief away',
  Gone = 'Gone',
}

export enum ThiefKind {
  Shoplifter = 'Shoplifter',
  TrolleyDash = 'Trolley dash',
}

export enum ThiefState {
  Walking = 'Walking',
  Taking = 'Taking stock',
  Escaping = 'Making for the door',
  Detained = 'Caught',
  Held = 'Waiting for the police',
  Questioned = 'Being questioned',
  InCustody = 'Arrested',
  Gone = 'Gone',
}
