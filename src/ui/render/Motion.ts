import type { Point } from '../../sim/types';
import { lerp } from '../../utils';
import type { Pose } from '../peopleArt';
import type { Person, Track, Tracked } from './types';

/** Smooths movement between ticks, and works out which way people face and how far they have walked. */
export class Motion {
  /** Remembers where people were last frame, to work out which way they face. */
  private readonly poses = new WeakMap<Person, Pose>();
  /** Where things were at the last two ticks, to draw smooth movement in between. */
  private readonly tracks = new WeakMap<Tracked, { from: Track; to: Track; tick: number }>();
  private tick = 0;
  /** How far from the last tick to the next, or 1 when there is no need to smooth anything. */
  private between = 1;

  /** Starts a frame `between` of the way from tick `tick` to the next. */
  frame(tick: number, between: number): void {
    this.tick = tick;
    this.between = between;
  }

  /** Where something is between the last two ticks. Everything is drawn a tenth of a second late. */
  smooth(key: Tracked, now: Track): Track {
    let track = this.tracks.get(key);
    const copy = { x: now.x, y: now.y, heading: now.heading };
    if (!track) {
      track = { from: copy, to: copy, tick: this.tick };
      this.tracks.set(key, track);
    } else if (track.tick !== this.tick) {
      track = { from: track.to, to: copy, tick: this.tick };
      this.tracks.set(key, track);
    }
    const { from, to } = track;
    const turn = Math.atan2(
      Math.sin(to.heading - from.heading),
      Math.cos(to.heading - from.heading),
    );
    return {
      x: lerp(from.x, to.x, this.between),
      y: lerp(from.y, to.y, this.between),
      heading: from.heading + turn * this.between,
    };
  }

  /** Derives facing and walking from movement since the last frame, turning smoothly. */
  pose(person: Person, position: Point, resting: number | null): Pose {
    const to = this.smooth(person, { ...position, heading: 0 });
    let pose = this.poses.get(person);
    if (!pose) {
      pose = { ...to, heading: -Math.PI / 2, stride: 0, walking: false };
      this.poses.set(person, pose);
    }
    const dx = to.x - pose.x;
    const dy = to.y - pose.y;
    const moved = Math.hypot(dx, dy);
    pose.walking = moved > 0.0006;
    const target = pose.walking ? Math.atan2(dy, dx) : (resting ?? pose.heading);
    const turn = Math.atan2(Math.sin(target - pose.heading), Math.cos(target - pose.heading));
    pose.heading += turn * 0.25;
    // Capped so that legs do not blur at high simulation speeds.
    pose.stride += Math.min(moved * 7, 0.6);
    pose.x = to.x;
    pose.y = to.y;
    return pose;
  }
}
