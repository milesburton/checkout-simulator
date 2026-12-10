import { ECONOMICS, TRAFFIC } from '../../data';
import type { Point } from '../types';
import { CAR_PARK, ROAD_ENDS, NEAR_LANE } from './layout';

/** Where a marshal stands. */
export enum MarshalPost {
  /** By the 'Car park full' sign, waving drivers in or on past. */
  Turning = 'At the turning',
  /** In the way in beside the lanes, pointing drivers to free spaces. */
  Lanes = 'In the lanes',
}

export interface Marshal {
  id: number;
  post: MarshalPost;
  position: Point;
  /** Where they are pointing, or the way they face when nobody needs directing. */
  facing: Point;
  /** Seconds left of waving their wand at a driver. */
  waving: number;
  /** What they last did, for the hover text. */
  doing: string;
}

/**
 * Traffic marshals in high-visibility jackets. With one, nobody can wait at the turning when the car
 * park is full, so the road keeps moving, and drivers are told where the spaces are. A second, in the
 * lanes, sees spaces come free and waves the next driver straight to them. Paid at the shop-floor
 * rate for every hour, busy or not.
 */
export class Marshals {
  readonly staff: Marshal[];

  constructor(count: number) {
    const posts = [MarshalPost.Turning, MarshalPost.Lanes].slice(0, count);
    this.staff = posts.map((post, i) => {
      const at = CAR_PARK.marshalPosts[i];
      const facing =
        post === MarshalPost.Turning ? { x: ROAD_ENDS.left, y: NEAR_LANE } : { ...at, x: at.x + 5 };
      return { id: i, post, position: { ...at }, facing, waving: 0, doing: 'Watching the traffic' };
    });
  }

  /** Somebody is holding the turning, so nobody stops on the road to wait for a space. */
  get atTurning(): boolean {
    return this.staff.length > 0;
  }

  /** How many there are: which of the TRAFFIC.noticeSpace ranges applies. */
  get count(): number {
    return this.staff.length;
  }

  /** The marshal at `post`, if there is one, waves a driver towards `to`. */
  wave(post: MarshalPost, to: Point, doing: string): void {
    const marshal = this.staff.find((each) => each.post === post);
    if (!marshal) return;
    Object.assign(marshal, { facing: to, waving: TRAFFIC.wave, doing });
  }

  update(dt: number): void {
    for (const marshal of this.staff) marshal.waving = Math.max(0, marshal.waving - dt);
  }

  /** Pay so far. */
  wages(clock: number): number {
    return ((this.staff.length * clock) / 3600) * ECONOMICS.shopFloorPerHour;
  }
}
