import type { RoomStyles } from '../model/roomStyle';
import type { MapModel } from '../parser';
import { mapPixelSize, renderBase, renderOverlay, type Overlay, type RenderOptions, type Theme } from '../render';
import css from './viewer.module.css';

/** CSS pixels per square at zoom 1. */
const BASE = 32;
const MAX_CANVAS_PIXELS = 24_000_000;

export interface Scene {
  model: MapModel;
  theme: Theme;
  options: Omit<RenderOptions, 'pxPerSquare'>;
  styles: RoomStyles;
}

/** Map position in squares (fractional). */
export interface MapPoint {
  x: number;
  y: number;
}

/**
 * Pointer handling is delegated to the app: `down` returns true to take over the drag
 * (e.g. moving a prop); otherwise dragging pans and a click without movement calls `click`.
 */
export interface PointerHandler {
  down?(p: MapPoint, e: PointerEvent): boolean;
  drag?(p: MapPoint, e: PointerEvent): void;
  up?(p: MapPoint, e: PointerEvent): void;
  click?(p: MapPoint, e: PointerEvent): void;
  hover?(p: MapPoint | null, e: PointerEvent | null): void;
}

/**
 * Pan (drag) and zoom (wheel) view of the rendered map. The base map is cached; props,
 * labels and selection are redrawn on top without re-rendering the base.
 */
export class Viewer {
  readonly el: HTMLDivElement;
  handler: PointerHandler = {};
  private canvas: HTMLCanvasElement;
  private base: HTMLCanvasElement;
  private baseKey = '';
  private baseModel: MapModel | null = null;
  private scene: Scene | null = null;
  private overlay: Overlay = { props: [] };
  private px = 0;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private renderTimer = 0;
  private fitted = false;
  /** Viewport size at the last layout, to keep the map centred when it changes. */
  private lastSize = { w: 0, h: 0 };

  constructor() {
    this.el = document.createElement('div');
    this.el.className = css.viewport!;
    this.canvas = document.createElement('canvas');
    this.canvas.className = css.canvas!;
    this.canvas.dataset.map = '';
    this.base = document.createElement('canvas');
    this.el.append(this.canvas);

    this.el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.el.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.el.addEventListener('pointermove', (e) => {
      if (e.buttons === 0) this.handler.hover?.(this.toMap(e), e);
    });
    this.el.addEventListener('pointerleave', () => this.handler.hover?.(null, null));
    // Panels opening/closing resize the viewport: keep zoom and the map's centre where they were
    // (refitting here made the map jump under the cursor on every room/prop click).
    new ResizeObserver(() => {
      const w = this.el.clientWidth;
      const h = this.el.clientHeight;
      if (this.scene && !this.fitted) this.fit();
      else if (this.lastSize.w && this.lastSize.h) {
        this.panX += (w - this.lastSize.w) / 2;
        this.panY += (h - this.lastSize.h) / 2;
        this.applyTransform();
      }
      this.lastSize = { w, h };
    }).observe(this.el);
  }

  setScene(scene: Scene, overlay: Overlay) {
    const sizeChanged =
      !this.scene || this.scene.model.width !== scene.model.width || this.scene.model.height !== scene.model.height;
    this.scene = scene;
    this.overlay = overlay;
    if (!this.fitted || sizeChanged) this.fit();
    else this.renderNow();
  }

  /** Redraw only props/labels/selection. */
  setOverlay(overlay: Overlay) {
    this.overlay = overlay;
    this.composite();
  }

  setCursor(cursor: string) {
    this.el.style.cursor = cursor;
  }

  fit() {
    if (!this.scene) return;
    const { width, height } = mapPixelSize(this.scene.model, { pxPerSquare: BASE, margin: this.scene.options.margin });
    const vw = this.el.clientWidth;
    const vh = this.el.clientHeight;
    if (!vw || !vh) return;
    this.fitted = true;
    this.zoom = Math.min(vw / width, vh / height) * 0.96;
    this.panX = (vw - width * this.zoom) / 2;
    this.panY = (vh - height * this.zoom) / 2;
    this.renderNow();
  }

  /** Map point (squares) → client pixels. Used by the dev test hook. */
  toScreen(pt: MapPoint): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const scale = BASE * this.zoom;
    const margin = this.scene?.options.margin ?? 0;
    return { x: rect.left + (pt.x + margin) * scale, y: rect.top + (pt.y + margin) * scale };
  }

  private toMap(e: { clientX: number; clientY: number }): MapPoint {
    const rect = this.canvas.getBoundingClientRect();
    const scale = BASE * this.zoom;
    const margin = this.scene?.options.margin ?? 0;
    return { x: (e.clientX - rect.left) / scale - margin, y: (e.clientY - rect.top) / scale - margin };
  }

  private renderOptions(): RenderOptions {
    return { ...this.scene!.options, pxPerSquare: this.px };
  }

  private renderNow() {
    if (!this.scene) return;
    const { model, theme, options, styles } = this.scene;
    const dpr = window.devicePixelRatio || 1;
    const css1 = mapPixelSize(model, { pxPerSquare: 1, margin: options.margin });
    this.px = Math.min(BASE * this.zoom * dpr, 200, Math.sqrt(MAX_CANVAS_PIXELS / (css1.width * css1.height)));
    // Selection lives in the overlay, so it is not part of the base cache key.
    const key = JSON.stringify([theme.id, this.px, { ...options, selectedRoom: null }, styles]);
    const size = mapPixelSize(model, { pxPerSquare: this.px, margin: options.margin });
    if (key !== this.baseKey || this.baseModel !== model) {
      this.base.width = size.width;
      this.base.height = size.height;
      renderBase(this.base.getContext('2d')!, model, theme, this.renderOptions(), styles);
      this.baseKey = key;
      this.baseModel = model;
    }
    this.canvas.width = size.width;
    this.canvas.height = size.height;
    this.composite();
    this.applyTransform();
  }

  private composite() {
    if (!this.scene || !this.px) return;
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    const { model, theme, styles } = this.scene;
    renderOverlay(ctx, model, theme, this.renderOptions(), styles, this.overlay);
  }

  private applyTransform() {
    if (!this.scene) return;
    const { width, height } = mapPixelSize(this.scene.model, {
      pxPerSquare: BASE * this.zoom,
      margin: this.scene.options.margin,
    });
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.style.transform = `translate(${this.panX}px, ${this.panY}px)`;
  }

  private scheduleRender() {
    window.clearTimeout(this.renderTimer);
    this.renderTimer = window.setTimeout(() => this.renderNow(), 150);
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    const rect = this.el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = Math.exp(-e.deltaY * 0.0015);
    const zoom = Math.min(8, Math.max(0.1, this.zoom * factor));
    const k = zoom / this.zoom;
    this.panX = mx - (mx - this.panX) * k;
    this.panY = my - (my - this.panY) * k;
    this.zoom = zoom;
    this.applyTransform();
    this.scheduleRender();
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    this.el.setPointerCapture(e.pointerId);
    const taken = this.handler.down?.(this.toMap(e), e) ?? false;
    const startX = e.clientX - this.panX;
    const startY = e.clientY - this.panY;
    const downX = e.clientX;
    const downY = e.clientY;
    let dragged = false;
    if (!taken) this.el.classList.add(css.dragging!);

    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 4) dragged = true;
      if (taken) {
        if (dragged) this.handler.drag?.(this.toMap(ev), ev);
        return;
      }
      this.panX = ev.clientX - startX;
      this.panY = ev.clientY - startY;
      this.applyTransform();
    };
    const up = (ev: PointerEvent) => {
      this.el.removeEventListener('pointermove', move);
      this.el.removeEventListener('pointerup', up);
      this.el.removeEventListener('pointercancel', up);
      this.el.classList.remove(css.dragging!);
      if (taken) this.handler.up?.(this.toMap(ev), ev);
      else if (!dragged && ev.type === 'pointerup') this.handler.click?.(this.toMap(ev), ev);
    };
    this.el.addEventListener('pointermove', move);
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
  }
}
