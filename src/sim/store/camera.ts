import { MAX_ZOOM, MIN_ZOOM, SITE } from '../../data';
import { clamp, project, screenToWorld, unproject } from '../../utils';
import type { Camera, Point, Viewport } from '../types';

/** Sets the zoom, keeping the world point under `anchor` (a screen position) where it is. */
export function zoomTo(camera: Camera, zoom: number, anchor: Point, viewport: Viewport): void {
  const before = screenToWorld(anchor, camera, viewport);
  camera.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const after = screenToWorld(anchor, camera, viewport);
  centreOn(camera, { x: camera.x + before.x - after.x, y: camera.y + before.y - after.y });
}

/** Moves the camera by a drag measured in screen pixels. */
export function panBy(camera: Camera, dx: number, dy: number): void {
  centreOn(camera, { x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom });
}

/** Points the camera at a world position, never further out than the edge of the site. */
export function centreOn(camera: Camera, world: Point): void {
  const tile = unproject(world);
  const x = clamp(tile.x, SITE.left, SITE.right);
  const y = clamp(tile.y, SITE.top, SITE.bottom);
  const inside = x === tile.x && y === tile.y;
  Object.assign(camera, inside ? { x: world.x, y: world.y } : project(x, y));
}
