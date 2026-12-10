import { Mobility } from '../../sim/types';

/** What a person looks like and what they are doing, as the renderer describes them. */

export const SKIN = ['#f0c8a4', '#e0ac84', '#c08a5e', '#8d5a38', '#5e3a24'];

export const HAIR = ['#1f1612', '#3d2819', '#6b4526', '#b98d4f', '#8f8d8a', '#8a3f1d'];

export const TROUSERS = ['#2c3646', '#3b3b3d', '#5b4c3c', '#1f2630', '#4a5a75'];

export const GROCERIES = ['#c8352d', '#e2b722', '#4f9a45', '#f1ece0', '#2f7fb8', '#b87333'];

/** Height of the top of somebody's head, in pixels. */
export const PERSON_HEIGHT = 40;

export enum Carrying {
  Nothing,
  Basket,
  Trolley,
  Bag,
  /** A roll cage of stock from the back. */
  Cage,
  /** A pump truck: bare, with a full pallet, or with a stack of empty ones. */
  PumpTruck,
  FullPallet,
  EmptyPallets,
  FrozenPallet,
  /** A mop, with a bucket alongside. */
  Mop,
  /** Somebody else's wheelchair: the hands are on its handles, which belong to the chair. */
  Handles,
}

/** What somebody's hands are doing while they stand or sit in one place. */
export enum Action {
  /** Shifting from foot to foot. */
  Waiting,
  /** Taking things off a shelf, or putting them on it. */
  Reaching,
  /** Passing shopping over a scanner. */
  Scanning,
  /** Pressing buttons or holding out a card. */
  Tapping,
  Wiping,
  Talking,
  Arguing,
  Phone,
  Radio,
  Writing,
  Eating,
  /** Holding a lit marshalling wand at their side. */
  Wand,
  /** Waving a lit marshalling wand to direct traffic. */
  Waving,
}

export interface Pose {
  /** Where they stand, in tiles. */
  x: number;
  y: number;
  /** Direction they face on the floor, in radians. 0 is along +x. */
  heading: number;
  /** Walking cycle, in radians. */
  stride: number;
  walking: boolean;
}

export interface Look {
  id: number;
  top: string;
  carrying: Carrying;
  /** Items visible in the basket or trolley. */
  items: number;
  /** High-visibility vest. */
  vest?: boolean;
  /** Colour of a cap or hood. */
  headwear?: string;
  seated?: boolean;
  /** White trim and a bobble on the headwear. */
  santa?: boolean;
  /** Colour of an insulated delivery bag on their back. */
  backpack?: string;
  umbrella?: string;
  /** In a wheelchair, on a scooter or pushing a pushchair. */
  mobility?: Mobility;
  /** Busy with their hands while standing still. */
  working?: boolean;
  action?: Action;
  /** Seconds of animation, for moving their hands. */
  time?: number;
}
