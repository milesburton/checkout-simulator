import { MEDICAL } from '../data';
import { LAYOUT } from '../tileMap';
import type { TileMap } from '../tileMap';
import { followPath, randomRange } from '../utils';
import type { Rng } from '../utils';
import { AmbulanceState } from './types';
import type { CustomerProfile, PatientKind, Point } from './types';

/** Somebody who has been taken ill. */
export interface Patient {
  readonly kind: PatientKind;
  /** Their number outside, on the way to the ambulance. */
  readonly id: number;
  /** A customer's profile, or null for staff. */
  readonly profile: CustomerProfile | null;
  /** Where they are: moved by the paramedics once they are on the stretcher. */
  readonly position: Point;
}

export interface Medic {
  readonly id: number;
  readonly position: Point;
  path: Point[];
}

const AROUND: readonly Point[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: -1 },
];

/** Floor round somebody, nearest first: where the paramedics and a first-aider kneel. */
export function spotsAround(map: TileMap, { x, y }: Point): Point[] {
  const here = { x: Math.round(x), y: Math.round(y) };
  const spots = AROUND.map((side) => ({ x: here.x + side.x, y: here.y + side.y })).filter((spot) =>
    map.isWalkable(spot.x, spot.y),
  );
  return spots.length > 0 ? spots : [here];
}

/**
 * Two paramedics who come in by the entrance, treat somebody where they are, and take them out to
 * the ambulance on a stretcher. The ambulance itself is outside, in the car park.
 */
export class AmbulanceCall {
  state = AmbulanceState.OnTheWay;
  medics: Medic[] = [];
  /** Which way the stretcher points. */
  heading = 0;

  private timer = 0;

  constructor(
    readonly patient: Patient,
    readonly calledAt: number,
    readonly arrivesAt: number,
    private readonly rng: Rng,
  ) {}

  get onStretcher(): boolean {
    return this.state === AmbulanceState.CarryingOut || this.state === AmbulanceState.Gone;
  }

  update(dt: number, clock: number, map: TileMap): void {
    const speed = this.onStretcher ? MEDICAL.carrySpeed : MEDICAL.speed;
    const arrived = this.medics
      .map(({ position, path }) => followPath(position, path, speed * dt))
      .every(Boolean);
    switch (this.state) {
      case AmbulanceState.OnTheWay: {
        if (clock < this.arrivesAt) break;
        const spots = spotsAround(map, this.patient.position);
        this.medics = [0, 1].map((id) => {
          const position = { x: LAYOUT.entrance.x + id, y: LAYOUT.entrance.y };
          return { id, position, path: map.findPath(position, spots[id % spots.length]) ?? [] };
        });
        this.state = AmbulanceState.Entering;
        break;
      }
      case AmbulanceState.Entering:
        if (!arrived) break;
        this.state = AmbulanceState.Treating;
        this.timer = randomRange(this.rng, ...MEDICAL.treatment);
        break;
      case AmbulanceState.Treating: {
        this.timer -= dt;
        if (this.timer > 0) break;
        this.state = AmbulanceState.CarryingOut;
        // One leads and the other follows, with the stretcher between them.
        const [lead, behind] = this.medics;
        lead.path = map.findPath(lead.position, LAYOUT.entrance) ?? [];
        behind.path = [{ ...lead.position }, ...lead.path];
        break;
      }
      case AmbulanceState.CarryingOut:
        this.carry();
        if (arrived) this.state = AmbulanceState.Gone;
        break;
      case AmbulanceState.Gone:
        break;
    }
  }

  /** Keeps the patient on the stretcher, between the two paramedics. */
  private carry(): void {
    const [lead, behind] = this.medics;
    const dx = lead.position.x - behind.position.x;
    const dy = lead.position.y - behind.position.y;
    if (Math.hypot(dx, dy) > 0.2) this.heading = Math.atan2(dy, dx);
    Object.assign(this.patient.position, {
      x: (lead.position.x + behind.position.x) / 2,
      y: (lead.position.y + behind.position.y) / 2,
    });
  }
}
