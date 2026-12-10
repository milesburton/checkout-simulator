import {
  DEFAULT_SPEED,
  ISO_HALF_HEIGHT,
  ISO_HALF_WIDTH,
  MAX_SPEED,
  MAX_ZOOM,
  MIN_ZOOM,
  SCENARIOS,
} from '../data';
import type { Store } from '../sim/Store';
import { clockFace, runStart } from '../sim/day';
import type { Point, Viewport } from '../sim/types';
import { clamp } from '../utils';
import { MiniMap } from './MiniMap';
import { describe } from './panel/describe';
import { DaySummary } from './panel/DaySummary';
import { element, setText } from './panel/format';
import { buildLegend } from './panel/legend';
import { SettingsForm } from './panel/SettingsForm';
import { StatsPanel } from './panel/StatsPanel';
import { Demo, DEMO_PAUSE_SECONDS, DEMO_SPEED } from './Demo';
import { ResultsPanel } from './ledger/ResultsPanel';
import { Renderer } from './Renderer';
import { Sound } from './Sound';

/** Wires the page to the store: controls, live stats, zoom, pan, tooltip and drawing. */
export class UI {
  /** Simulated seconds per real second. */
  speed = DEFAULT_SPEED;
  paused = false;

  private readonly canvas = element('map', HTMLCanvasElement);
  private readonly tooltip = element('tooltip', HTMLDivElement);
  private readonly settings: SettingsForm;
  private readonly panel: StatsPanel;
  private readonly renderer: Renderer;
  private readonly miniMap: MiniMap;
  private readonly sound = new Sound();
  /** Seconds of animation shown so far. Stops while paused. */
  private time = 0;
  private readonly feed = element('feed', HTMLOListElement);
  private readonly summary: DaySummary;
  private readonly demo: Demo;
  private readonly results: ResultsPanel;
  private viewport: Viewport = { width: 1, height: 1 };
  private pointer: Point | null = null;

  constructor(private readonly store: Store) {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.renderer = new Renderer(ctx);
    this.miniMap = new MiniMap(element('minimap', HTMLCanvasElement), (world) =>
      store.centreOn(world),
    );

    this.resize();
    this.fitStore();
    new ResizeObserver(() => this.resize()).observe(this.canvas);

    this.settings = new SettingsForm(store, this.speed);
    this.panel = new StatsPanel(store);
    this.summary = new DaySummary(document.body, () => {
      this.feed.replaceChildren();
      this.demo.cancel();
      store.reset(this.settings.read());
      this.setPaused(false);
    });
    this.demo = new Demo(
      store,
      (active) => {
        const btn = element('demo', HTMLButtonElement);
        btn.setAttribute('aria-pressed', String(active));
        btn.textContent = active ? 'Demo on' : 'Demo';
        if (active) {
          this.speed = DEMO_SPEED;
          this.settings.inputs.speed.value = String(DEMO_SPEED);
          this.showSettings();
        }
      },
      () => {
        this.summary.dismiss();
        this.feed.replaceChildren();
      },
    );
    this.results = new ResultsPanel();
    const resultsContainer = document.getElementById('panel-results');
    if (resultsContainer) resultsContainer.append(this.results.section);

    store.events.on('notice', ({ text, clock }) => this.addNotice(text, clock));
    store.events.on('finished', (stats) => {
      this.summary.show(stats, this.demo.active ? DEMO_PAUSE_SECONDS : undefined);
      const idx = Number(this.settings.choices.scenario.value);
      const scenarioName = Number.isFinite(idx) && this.settings.choices.scenario.value !== ''
        ? (SCENARIOS[idx]?.name ?? 'Custom')
        : 'Custom';
      this.results.record({
        at: new Date().toISOString(),
        scenario: scenarioName,
        seed: store.config.seed,
        clockSeconds: stats.clockSeconds,
        netProfit: stats.netProfit,
        totalRevenue: stats.totalRevenue,
        margin: stats.totalRevenue > 0 ? stats.netProfit / stats.totalRevenue : 0,
        customersServed: stats.customersServed,
        customersAbandoned: stats.customersAbandoned,
        avgQueueSeconds: stats.avgQueueSeconds,
        wontReturn: stats.mood.wontReturn,
        walkOutValue: stats.walkOuts.value,
        incidentCount: stats.incidents.log.length,
        writtenOffCost: stats.incidents.writtenOffCost,
      });
    });

    this.bindControls();
    this.bindCamera();
    this.bindTabs();
    buildLegend();
    for (const name of ['scan', 'error', 'guardianArrival', 'alarm'] as const) {
      store.events.on(name, () => this.sound.play(name));
    }
  }

  private addNotice(text: string, clock: number): void {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = clockFace(runStart(this.store.config) + clock);
    row.append(time, text);
    this.feed.prepend(row);
    while (this.feed.children.length > 4) this.feed.lastElementChild?.remove();
  }

  /** Called every animation frame. */
  render(elapsed: number): void {
    if (!this.paused) this.time += elapsed;
    this.renderer.draw(this.store, this.viewport, window.devicePixelRatio, this.time, this.speed);
    this.miniMap.draw(this.store, this.viewport);
    this.panel.render(this.paused, () => this.showSettings());
    this.renderTooltip();
  }

  private bindControls(): void {
    const { inputs, form } = this.settings;
    this.syncZoom();
    form.addEventListener('input', () => this.showSettings());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.feed.replaceChildren();
      this.store.reset(this.settings.read());
      this.setPaused(false);
      this.showSettings();
    });
    inputs.speed.addEventListener('input', () => {
      this.speed = inputs.speed.valueAsNumber;
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      button.addEventListener('click', () => {
        this.speed = Number(button.dataset.speed);
        inputs.speed.max = String(MAX_SPEED);
        inputs.speed.value = String(this.speed);
        this.showSettings();
      });
    }
    inputs.zoom.addEventListener('input', () => {
      const { width, height } = this.viewport;
      this.store.zoomTo(inputs.zoom.valueAsNumber, { x: width / 2, y: height / 2 }, this.viewport);
    });
    element('pause', HTMLButtonElement).addEventListener('click', () =>
      this.setPaused(!this.paused),
    );
    element('demo', HTMLButtonElement).addEventListener('click', () => this.demo.toggle());
    const mute = element('mute', HTMLButtonElement);
    mute.addEventListener('click', () => {
      this.sound.muted = !this.sound.muted;
      mute.textContent = this.sound.muted ? 'Sound off' : 'Sound on';
      mute.setAttribute('aria-pressed', String(!this.sound.muted));
    });
    this.showSettings();
  }

  private bindTabs(): void {
    const tabs = [
      { id: 'tab-setup',   panels: ['controls']       },
      { id: 'tab-stats',   panels: ['panel-stats']    },
      { id: 'tab-results', panels: ['panel-results']  },
    ];
    const activate = (tabId: string): void => {
      for (const { id, panels } of tabs) {
        const btn = document.getElementById(id);
        const active = id === tabId;
        btn?.setAttribute('aria-pressed', String(active));
        btn?.classList.toggle('active', active);
        for (const panelId of panels) {
          const panelEl = document.getElementById(panelId);
          if (panelEl) panelEl.hidden = !active;
        }
      }
    };

    for (const { id } of tabs) {
      document.getElementById(id)?.addEventListener('click', () => activate(id));
    }

    // Show setup by default; hide stats and results
    document.getElementById('panel-stats')!.hidden = true;
    document.getElementById('panel-results')!.hidden = true;
  }

  private bindCamera(): void {
    const { canvas, store } = this;
    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        // Some browsers report lines rather than pixels.
        const pixels =
          event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
        const anchor = { x: event.offsetX, y: event.offsetY };
        store.zoomTo(store.camera.zoom * Math.exp(-pixels * 0.0015), anchor, this.viewport);
        this.syncZoom();
      },
      { passive: false },
    );
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add('dragging');
      this.pointer = { x: event.offsetX, y: event.offsetY };
    });
    canvas.addEventListener('pointermove', (event) => {
      const next = { x: event.offsetX, y: event.offsetY };
      if (this.pointer && canvas.hasPointerCapture(event.pointerId)) {
        store.panBy(next.x - this.pointer.x, next.y - this.pointer.y);
      }
      this.pointer = next;
    });
    const release = (): void => canvas.classList.remove('dragging');
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
    });
  }

  private showSettings(): void {
    this.settings.show(this.speed);
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    element('pause', HTMLButtonElement).textContent = paused ? 'Resume' : 'Pause';
  }

  private syncZoom(): void {
    this.settings.inputs.zoom.value = String(this.store.camera.zoom);
    setText(element('zoom-value', HTMLOutputElement), `${this.store.camera.zoom.toFixed(2)}×`);
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.canvas;
    this.viewport = { width: clientWidth, height: clientHeight };
    this.canvas.width = Math.round(clientWidth * window.devicePixelRatio);
    this.canvas.height = Math.round(clientHeight * window.devicePixelRatio);
  }

  /** Starts with the whole store in view, if the window is big enough for that. */
  private fitStore(): void {
    const { map, camera } = this.store;
    const { width, height } = this.viewport;
    const span = map.width + map.height;
    const fit = Math.min(
      width / ((span + 2) * ISO_HALF_WIDTH),
      // Leave headroom for the back walls.
      height / ((span + 12) * ISO_HALF_HEIGHT),
    );
    camera.zoom = clamp(fit, MIN_ZOOM, MAX_ZOOM);
    // Centre the diamond itself, whose middle is not the middle of the floor.
    this.store.centreOn({
      x: ((map.width - map.height) / 2) * ISO_HALF_WIDTH,
      y: (span / 2 - 2) * ISO_HALF_HEIGHT,
    });
  }

  private renderTooltip(): void {
    const text = this.pointer ? describe(this.store, this.viewport, this.pointer) : null;
    this.tooltip.hidden = text === null;
    if (!this.pointer || text === null) return;
    setText(this.tooltip, text);
    const { offsetWidth, offsetHeight } = this.tooltip;
    const x = clamp(this.pointer.x + 16, 0, this.viewport.width - offsetWidth - 8);
    const y = clamp(this.pointer.y + 16, 0, this.viewport.height - offsetHeight - 8);
    this.tooltip.style.transform = `translate(${x}px, ${y}px)`;
  }
}
