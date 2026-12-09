/** Positions, the screen and the camera. */

export interface Point {
  x: number;
  y: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** The camera looks at a world-pixel position, which is drawn at the viewport centre. */
export interface Camera extends Point {
  zoom: number;
}
