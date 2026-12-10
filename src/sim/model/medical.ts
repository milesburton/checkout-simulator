/** People taken ill, and the ambulance crew who come for them. */

export enum AmbulanceState {
  OnTheWay = 'On the way',
  Entering = 'Going to the patient',
  Treating = 'Treating the patient',
  CarryingOut = 'Taking the patient to the ambulance',
  Gone = 'Gone',
}

/** Who has been taken ill. */
export enum PatientKind {
  Customer = 'customer',
  Cashier = 'cashier',
  Guardian = 'guardian',
}
