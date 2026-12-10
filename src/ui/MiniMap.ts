import { ISO_HALF_HEIGHT, ISO_HALF_WIDTH, TILE_SIZE } from '../data';
import type { Store } from '../sim/Store';
import type { Point, Viewport } from '../sim/types';
import type { TileMap } from '../tileMap';
import { project, screenToWorld } from '../utils';
import { onTop } from './iso';
import { PROFILE_COLOURS, STAFF_COLOURS } from './Renderer';

/** Mini-map pixels per world pixel. */
const SCALE = 0.094;
/** Space around the store, in mini-map pixels. */
const MARGIN = 6;

/** The whole store in the corner, with the current view outlined. Click or drag to move it. */
export class MiniMap {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly background = document.createElement('canvas');
  private drawnMap: TileMap | null = null;
  /** Mini-map position of the store's far corner, which is the world origin. */
  private origin: Point = { x: 0, y: 0 };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onNavigate: (world: Point) => void,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;

    const navigate = (event: PointerEvent): void => {
      // offsetX/offsetY are measured inside the border, like the drawing itself.
      onNavigate({
        x: (event.offsetX - this.origin.x) / SCALE,
        y: (event.offsetY - this.origin.y) / SCALE,
      });
    };
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      navigate(event);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (canvas.hasPointerCapture(event.pointerId)) navigate(event);
    });
  }

  draw(store: Store, viewport: Viewport): void {
    const { ctx, canvas } = this;
    if (this.drawnMap !== store.map) this.redrawBackground(store.map);
    ctx.drawImage(this.background, 0, 0);

    for (const { position, profile } of store.customers) {
      this.dot(position, PROFILE_COLOURS[profile], 2.4);
    }
    for (const { position } of store.cashiers) this.dot(position, STAFF_COLOURS.cashier, 2.4);
    for (const { position } of store.guardians) this.dot(position, '#1a1a1a', 4);
    for (const { position } of store.securityGuards) {
      this.dot(position, STAFF_COLOURS.security, 4);
    }
    for (const { position } of store.police?.officers ?? []) this.dot(position, '#2a62d8', 5);
    for (const { position } of store.medical.call?.medics ?? []) this.dot(position, '#174a31', 5);
    for (const { position } of store.couriers) this.dot(position, STAFF_COLOURS.courier, 4);
    for (const { position } of store.warehouseWorkers) {
      this.dot(position, STAFF_COLOURS.warehouse, 3);
    }
    for (const { position } of store.orderStaff) this.dot(position, STAFF_COLOURS.orders, 3);
    for (const { position, noticed } of store.thieves) {
      if (noticed) this.dot(position, '#e0201b', 5);
    }

    const topLeft = this.place(screenToWorld({ x: 0, y: 0 }, store.camera, viewport));
    const size = SCALE / store.camera.zoom;
    const left = Math.max(1, topLeft.x);
    const top = Math.max(1, topLeft.y);
    const right = Math.min(canvas.width - 1, topLeft.x + viewport.width * size);
    const bottom = Math.min(canvas.height - 1, topLeft.y + viewport.height * size);
    ctx.strokeStyle = '#d11313';
    ctx.lineWidth = 2;
    ctx.strokeRect(left, top, right - left, bottom - top);
  }

  private place(world: Point): Point {
    return { x: this.origin.x + world.x * SCALE, y: this.origin.y + world.y * SCALE };
  }

  private dot(tile: Point, colour: string, size: number): void {
    const { x, y } = this.place(project(tile.x + 0.5, tile.y + 0.5));
    this.ctx.fillStyle = colour;
    this.ctx.fillRect(x - size / 2, y - size / 2, size, size);
  }

  private redrawBackground(map: TileMap): void {
    const span = map.width + map.height;
    this.origin = { x: MARGIN + map.height * ISO_HALF_WIDTH * SCALE, y: MARGIN };
    for (const canvas of [this.canvas, this.background]) {
      canvas.width = Math.round(span * ISO_HALF_WIDTH * SCALE + MARGIN * 2);
      canvas.height = Math.round(span * ISO_HALF_HEIGHT * SCALE + MARGIN * 2);
    }
    const ctx = this.background.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#7d9a5c';
      ctx.fillRect(0, 0, this.background.width, this.background.height);
      ctx.translate(this.origin.x, this.origin.y);
      ctx.scale(SCALE, SCALE);
      onTop(ctx, 0, 0, 0, () => map.drawOverview(ctx, TILE_SIZE));
    }
    this.drawnMap = map;
  }
}
