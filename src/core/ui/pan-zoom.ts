/**
 * A frame to move around a drawing in: a scene too large for its panel at a size its labels can be read at. The
 * content is fitted into the frame, whole and centred, until the reader moves it; from then on the view is theirs.
 * The arithmetic is pure (`fitView`, `zoomAbout`, `pinchView` …); `attachPanZoom` is the controller that reads the
 * gestures, and `panZoomControls` draws its three buttons.
 */
import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { buttonClass } from "./button";

/** Where the content is drawn in its frame: its top left corner, in the frame's pixels, and how much it is enlarged. */
export interface PanZoomView {
  x: number;
  y: number;
  /** 1 is the content's own size. */
  scale: number;
}
/** A width and a height, in pixels. */
export type PanZoomSize = [width: number, height: number];
/** A point in the frame, in pixels from its top left corner. */
export type PanZoomPoint = [x: number, y: number];
/** A box in the frame, in pixels from its top left corner. */
export type PanZoomBox = [left: number, top: number, right: number, bottom: number];
/** The least and the most a view may be enlarged. */
export type PanZoomRange = [min: number, max: number];

/** What a `PanZoom` tells its controls and the app: how large the content is drawn, and whether the frame still fits it. */
export interface PanZoomState {
  /** 1 is the content's own size. */
  scale: number;
  /** The frame is fitting the content (or showing a `spotlight`): the reader has not taken the view, or gave it back. */
  fitted: boolean;
}

export interface PanZoomHandlers {
  /** Called when the scale changes, and when the reader takes the view or gives it back (Fit). It starts as `{ scale: 1, fitted: true }`. */
  onViewChange?: (state: PanZoomState) => void;
  /** The most the reader can enlarge the content: 1 is its own size. Default 6. Read at every gesture, so it may be a getter. */
  maxZoom?: number;
}

/** The `PanZoom` component's props: the controller's, the frame's name and what to show. */
export interface PanZoomOptions extends PanZoomHandlers {
  /** Names the frame for assistive technology: what is in it ("The yard"). Required. */
  label: string;
  /**
   * The id of something in the content to move in on (what it carries as `data-select`: a station, an item, a
   * critter, a cart), for as long as it is given and the reader has not taken the view: an unattended display shows
   * where something just happened. The view glides there, and back to the fit when it is taken away. All of the thing
   * is framed: 2.5 times the fitted size, or less where that would leave some of it out of the frame. A mover that loops
   * round a route is followed each frame, at one scale, until it stops.
   */
  spotlight?: string;
  class?: string;
}

/** What a `PanZoom` shows before it has measured anything. */
export const PAN_ZOOM_START: PanZoomState = { scale: 1, fitted: true };
/**
 * How far a press may wander, in pixels, and still be a click: one finger, the point between two, or how far apart two
 * are. Past it, it is a drag or a pinch, and its click is swallowed.
 */
export const PAN_ZOOM_DRAG = 4;
/** The most a view is enlarged, unless `maxZoom` says otherwise. */
export const PAN_ZOOM_MAX = 6;
/** The most a small drawing is enlarged to fit its frame. */
export const PAN_ZOOM_FIT_MAX = 2;
/** One press of a zoom button, or of + and −. */
export const PAN_ZOOM_STEP = 1.3;
/** One press of an arrow key, in pixels. */
export const PAN_ZOOM_NUDGE = 64;
/** How much of the content stays in the frame however far it is dragged, in pixels. */
const KEEP = 32;
/**
 * How far, in pixels of the frame, the spotlit thing may drift before the view follows it: a label whose text grows
 * does not stir the view, a crate sent on does.
 */
const DRIFT = 16;
/**
 * How often, at most, the content's `--pan-zoom-scale` is written, in ms: each write restyles everything in the content
 * (a hall of a thousand parts takes several ms), so under a hand that zooms it follows a step behind, and lands on
 * the scale the hand leaves.
 */
const RESTYLE = 120;
/** How long, in ms, the view takes to move in on a spotlit thing that moves round a loop: as long as a view's glide. */
const CHASE = 700;
/** How often, at most, in ms, a thing followed round its loop is looked up again while the content does not change. */
const LOOK_AGAIN = 250;

const IDENTITY: PanZoomView = { x: 0, y: 0, scale: 1 };
const finite = (...values: number[]) => values.every(Number.isFinite);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Class recipes for the frame and what it holds. */
export const PAN_ZOOM = {
  /**
   * The frame: it clips its content and takes the pointer's gestures itself (`touch-action: none`), so a drag or a
   * pinch inside it moves the content, not the page. Give it a height.
   */
  root: (className?: string) =>
    cn("relative cursor-grab touch-none overflow-hidden select-none data-dragging:cursor-grabbing", className),
  /**
   * The element that holds the content (`data-part="content"`), at its own size. It glides only when the frame moves
   * the view (to a spotlight and back, Fit, a new size: 700 ms; a button or a key: 200 ms): under the reader's hand
   * it follows at once. Nothing else on it transitions: with motion reduced every transition still runs for a moment,
   * and a frame shown from a hidden box would paint its first frame unfitted.
   */
  content:
    "absolute top-0 left-0 w-max origin-top-left transition-none ease-snap data-[glide=step]:transition-transform data-[glide=step]:duration-200 data-[glide=view]:transition-transform data-[glide=view]:duration-700",
  /** The plate the buttons stand on, in the frame's bottom right corner. */
  controls:
    "absolute right-2 bottom-2 flex cursor-default items-center gap-1 rounded-sm border border-edge bg-paper p-1",
  /** A button that says it does nothing now (`aria-disabled`), and keeps the focus. */
  control: "aria-disabled:pointer-events-none aria-disabled:opacity-45",
};

/** The view that shows all of the content, centred, enlarged at most `most` times. Nothing to measure: the content as it lies. */
export function fitView(frame: PanZoomSize, content: PanZoomSize, most = PAN_ZOOM_FIT_MAX): PanZoomView {
  const [fw, fh] = frame;
  const [cw, ch] = content;
  if (!finite(fw, fh, cw, ch, most) || !(fw > 0 && fh > 0 && cw > 0 && ch > 0 && most > 0)) return IDENTITY;
  const scale = Math.min(fw / cw, fh / ch, most);
  return { scale, x: (fw - cw * scale) / 2, y: (fh - ch * scale) / 2 };
}

/**
 * How far the reader may zoom: out to half the fitted size, in to `max` times the content's own size (or to the
 * fitted size, where that is larger).
 */
export function zoomRange(fit: PanZoomView, max = PAN_ZOOM_MAX): PanZoomRange {
  const most = Number.isFinite(max) && max > 0 ? max : PAN_ZOOM_MAX;
  const fitted = Number.isFinite(fit.scale) && fit.scale > 0 ? fit.scale : 1;
  return [Math.min(fitted / 2, most), Math.max(most, fitted)];
}

/** `view` enlarged `factor` times about `point`: what is under that point of the frame stays under it. */
export function zoomAbout(
  view: PanZoomView,
  [px, py]: PanZoomPoint,
  factor: number,
  [min, max]: PanZoomRange = [0, Infinity],
): PanZoomView {
  if (!finite(px, py, factor) || !(factor > 0)) return view;
  const scale = clamp(view.scale * factor, min, max);
  const by = scale / view.scale;
  return { scale, x: px - (px - view.x) * by, y: py - (py - view.y) * by };
}

/** `view` moved by `dx` and `dy` pixels. */
export function panBy(view: PanZoomView, dx: number, dy: number): PanZoomView {
  return finite(dx, dy) ? { ...view, x: view.x + dx, y: view.y + dy } : view;
}

/**
 * The view two fingers make of `view` by moving from `from` to `to`: enlarged by how far they spread, about the
 * point between them, and carried along with that point.
 */
export function pinchView(
  view: PanZoomView,
  from: [PanZoomPoint, PanZoomPoint],
  to: [PanZoomPoint, PanZoomPoint],
  range: PanZoomRange = [0, Infinity],
): PanZoomView {
  const mid = ([a, b]: [PanZoomPoint, PanZoomPoint]): PanZoomPoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const spread = ([a, b]: [PanZoomPoint, PanZoomPoint]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [was, now] = [spread(from), spread(to)];
  const [m0, m1] = [mid(from), mid(to)];
  // fingers that started on one point say nothing about scale
  const zoomed = zoomAbout(view, m0, was > 0 && now > 0 ? now / was : 1, range);
  return panBy(zoomed, m1[0] - m0[0], m1[1] - m0[1]);
}

/**
 * How much one wheel event zooms (with Ctrl or ⌘ held, or a pinch on a trackpad, which arrives as one), for a
 * `deltaY` in pixels. A trackpad sends many small ones; one notch of a mouse's wheel (100 or more) is held to about a
 * third, so a notch does not jump.
 */
export const wheelZoom = (deltaY: number) => (Number.isFinite(deltaY) ? Math.exp(-clamp(deltaY, -30, 30) * 0.01) : 1);

/** Whether a press that has moved `dx` and `dy` pixels is a drag: its click is then not a click. */
export const isDrag = (dx: number, dy: number, start = PAN_ZOOM_DRAG) => Math.hypot(dx, dy) >= start;

/** How far from the frame's edges, in pixels, a spotlit thing is kept, and what the keyboard brings into the frame. */
const MARGIN = 8;
const SVG = "http://www.w3.org/2000/svg";
/** What a keyframe holds besides the properties it animates, and what only shows and hides a thing (a mover's copies). */
const STILL_KEYS = new Set(["offset", "computedOffset", "easing", "composite", "visibility", "opacity"]);
/** The box round two boxes. */
const union = (a: PanZoomBox, b: PanZoomBox): PanZoomBox => [
  Math.min(a[0], b[0]),
  Math.min(a[1], b[1]),
  Math.max(a[2], b[2]),
  Math.max(a[3], b[3]),
];

/**
 * The view that moves in on `centre`, a point of the content in its own pixels: in the middle of the frame, at two
 * and a half times the fitted size, no further than twice the content's own size and never smaller than the fit.
 * Given `size`, the thing's own (in the content's pixels), less near where that would leave some of it out of the
 * frame (8px in from its edges): a large thing is framed whole, a small one still at two and a half times the fit.
 */
export function spotlightView(
  [cx, cy]: PanZoomPoint,
  [fw, fh]: PanZoomSize,
  fit: PanZoomView,
  size?: PanZoomSize,
): PanZoomView {
  if (!finite(cx, cy, fw, fh)) return fit;
  const [w, h] = size ?? [0, 0];
  const room = (frame: number, length: number) =>
    Number.isFinite(length) && length > 0 ? Math.max(0, frame - 2 * MARGIN) / length : Infinity;
  const scale = Math.max(fit.scale, Math.min(PAN_ZOOM_FIT_MAX, fit.scale * 2.5, room(fw, w), room(fh, h)));
  return { scale, x: fw / 2 - cx * scale, y: fh / 2 - cy * scale };
}

/**
 * `view` moved the least that brings `box` (what the keyboard moved focus to) inside the frame, `margin` pixels from
 * its edges, and clear of each of `avoid` (what the frame draws over its content: its controls), by as much again.
 * Something larger than the frame shows its start.
 */
export function revealView(
  view: PanZoomView,
  [left, top, right, bottom]: PanZoomBox,
  [fw, fh]: PanZoomSize,
  margin = MARGIN,
  avoid: PanZoomBox[] = [],
): PanZoomView {
  if (!finite(left, top, right, bottom, fw, fh)) return view;
  // half a pixel short of the margin is in: a view is drawn to a hundredth of a pixel, and measured back from that
  const shift = (lo: number, hi: number, size: number) => {
    if (lo < margin - 0.5 || hi - lo > size - 2 * margin) return margin - lo;
    return hi > size - margin + 0.5 ? size - margin - hi : 0;
  };
  let [dx, dy] = [shift(left, right, fw), shift(top, bottom, fh)];
  const inFrame = (l: number, t: number, r: number, b: number) =>
    l >= margin - 0.5 && t >= margin - 0.5 && r <= fw - margin + 0.5 && b <= fh - margin + 0.5;
  for (const [al, at, ar, ab] of avoid) {
    if (!finite(al, at, ar, ab)) continue;
    const [l, t, r, b] = [left + dx, top + dy, right + dx, bottom + dy];
    if (!(l < ar + margin - 0.5 && r > al - margin + 0.5 && t < ab + margin - 0.5 && b > at - margin + 0.5)) continue;
    // the least further move that clears it and stays in the frame: up first, then left, down, right
    const ways: PanZoomPoint[] = [
      [0, at - margin - b],
      [al - margin - r, 0],
      [0, ab + margin - t],
      [ar + margin - l, 0],
    ];
    let best: PanZoomPoint | undefined;
    for (const [x, y] of ways)
      if (inFrame(l + x, t + y, r + x, b + y) && (!best || Math.hypot(x, y) < Math.hypot(...best))) best = [x, y];
    if (best) [dx, dy] = [dx + best[0], dy + best[1]];
  }
  return dx === 0 && dy === 0 ? view : panBy(view, dx, dy);
}

/** `view` held where at least a strip of the content is still in the frame, so it cannot be dragged out of sight. */
export function keepInFrame(view: PanZoomView, [fw, fh]: PanZoomSize, [cw, ch]: PanZoomSize): PanZoomView {
  if (!finite(view.x, view.y, view.scale, fw, fh, cw, ch) || !(view.scale > 0)) return IDENTITY;
  const hold = (at: number, frame: number, size: number) => {
    const keep = Math.min(KEEP, size, frame);
    return frame > 0 && size > 0 ? clamp(at, keep - size, frame - keep) : at;
  };
  const x = hold(view.x, fw, cw * view.scale);
  const y = hold(view.y, fh, ch * view.scale);
  return x === view.x && y === view.y ? view : { ...view, x, y };
}

/** The CSS transform that draws `view`, for the content's element (its origin is its top left corner). */
export function viewTransform({ x, y, scale }: PanZoomView) {
  const n = (v: number, places: number) => (Number.isFinite(v) ? +v.toFixed(places) : 0);
  return `translate(${n(x, 2)}px, ${n(y, 2)}px) scale(${Number.isFinite(scale) && scale > 0 ? +scale.toFixed(4) : 1})`;
}

/** A scale as the controls show it: "125%". */
export const zoomPercent = (scale: number) => `${Number.isFinite(scale) ? Math.round(scale * 100) : 100}%`;

/**
 * The frame's controls: how large the content is drawn, a button to zoom out, one to zoom in, and Fit, which hands
 * the view back to the frame (it does nothing, and says so, while the frame has it). `attachPanZoom` makes them
 * answer. Draw them last in the frame, after the content.
 */
export function panZoomControls({ scale, fitted }: PanZoomState): VNode {
  const button = (zoom: "out" | "in", label: string, sign: string) =>
    h(
      "button",
      {
        type: "button",
        "data-zoom": zoom,
        "aria-label": label,
        class: buttonClass({ variant: "ghost", size: "icon-sm" }),
      },
      sign,
    );
  return h(
    "div",
    { "data-part": "controls", role: "group", "aria-label": "View", class: PAN_ZOOM.controls },
    h("span", { "data-part": "zoom", class: "num px-1 text-xs text-ink-2" }, zoomPercent(scale)),
    button("out", "Zoom out", "−"),
    button("in", "Zoom in", "+"),
    h(
      "button",
      {
        type: "button",
        "data-zoom": "fit",
        // not `disabled`: the button a keyboard just pressed keeps the focus
        "aria-disabled": fitted ? "true" : undefined,
        class: buttonClass({ variant: "ghost", size: "sm", class: PAN_ZOOM.control }),
      },
      "Fit",
    ),
  );
}

/**
 * Make a frame pan and zoom its content. `frame` is the element with `PAN_ZOOM.root()`; its child marked
 * `data-part="content"` (`PAN_ZOOM.content`) holds what is moved, and `panZoomControls` its buttons. Reads `on` when
 * something happens, so a shell can attach once and keep the handlers current. Returns a cleanup function.
 *
 * - The content is fitted to the frame, whole and centred, and fitted again when either changes size, until the reader
 *   moves it. Then the view is theirs until they press Fit. A frame that is hidden (a closed `Collapsible`,
 *   `Disclosure` or `Dialog`) keeps its view, and shows it, fitted to its new size, from the first frame it is drawn again.
 * - A drag pans. So does the wheel, both ways. Two fingers on a touch screen pinch and carry. A pinch on a trackpad,
 *   or the wheel with Ctrl or ⌘ held, zooms about the pointer. The page behind does not scroll or zoom meanwhile. A
 *   hand that takes the content while it glides takes it where it is drawn, and the frame does not move it from under
 *   a hand that holds it. What the wheel or a key does meanwhile, the hand goes on from.
 * - The click that ends a drag or a pinch of `PAN_ZOOM_DRAG` pixels or more never reaches the content: panning selects
 *   nothing. Fingers that rest and jitter by less are a click, and leave a glide or a spotlight to go on.
 * - With the keyboard on the controls, the arrow keys pan, + and − zoom and 0 fits. What a key moves focus to inside
 *   the content is brought into the frame, clear of the controls, there where a glide under way is going.
 * - While the frame carries `data-spotlight` and the view is not the reader's, it moves in on what carries that id as
 *   `data-select`, all of it in the frame (`spotlightView`), and stays with it: to where it is going while it glides,
 *   after it when it moves, and to it when it comes into the content. What is too large to frame whole even at the fit
 *   keeps its button (the `[data-select]` element with `role="button"`: what the reader chose it by) in the frame.
 * - What loops round a route (a running cart, drone or agent with `select`: an animation without end that moves it, on
 *   it or on what holds it) is followed every animation frame instead: the view moves in on it over 700 ms, then keeps
 *   the copy of it shown now in the middle of the frame, at the scale chosen from its size when it was spotlit. It stops
 *   at once when the reader takes the view, the spotlight goes, the thing stops looping (it is then framed where it
 *   stands), the frame or the tab is hidden or the frame is scrolled out of sight, or on cleanup. Shown again from a
 *   hidden box, it is on the thing from the first frame it is drawn, and follows it from there. With motion reduced
 *   nothing loops, and nothing is followed. Another thing spotlit in its place is moved over to the same way, and what
 *   carries the id without looping (a label) is not followed.
 *
 * The view glides (a CSS transition, which reduced motion turns off) only when the frame moves it; under the
 * reader's hand it follows at once. The content carries the scale it is drawn at as `--pan-zoom-scale`, so a line
 * can keep its width on screen (`screenStroke`). Do not give a scene inside it `fit`: the frame does the fitting.
 */
export function attachPanZoom(frame: HTMLElement, on: PanZoomHandlers = {}): () => void {
  const found = [...frame.children].find((el) => el.getAttribute("data-part") === "content");
  if (!(found instanceof HTMLElement))
    throw new Error('attachPanZoom: the frame has no child marked data-part="content"');
  const content = found;
  const win = frame.ownerDocument.defaultView;

  let fit = IDENTITY;
  /** The reader's own view; none, and the frame fits the content or shows the spotlight. */
  let own: PanZoomView | undefined;
  let lit: PanZoomView | undefined;
  /** What `lit` frames, in the content's own pixels. */
  let litBox: PanZoomBox | undefined;
  /** The view the content is drawn at, or gliding to. */
  let shown = IDENTITY;
  let told = PAN_ZOOM_START;
  /** Nothing measured since the frame was last drawn at a size: hidden, or not laid out yet. */
  let unseen = true;
  /**
   * Hidden while it keeps its size (a closed `<details>`): nothing that tells of a size tells when it is drawn again.
   * One hidden by having none (`display: none`, a closed `<dialog>`) is told of by the ResizeObserver, once the scene in
   * it has put its loops on the page's clock.
   */
  let shut = false;
  /** The glide a press stopped where the content was drawn: it goes on if the press is only a click. */
  let halted: "step" | "view" | undefined;
  /** What the frame would have moved while a hand held the content: it moves when the hand lets go, if it only clicked. */
  let due = false;
  let alive = true;

  const frameSize = (): PanZoomSize => [frame.clientWidth, frame.clientHeight];
  // layout sizes: the transform does not change them
  const contentSize = (): PanZoomSize => [content.offsetWidth, content.offsetHeight];
  const range = () => zoomRange(fit, on.maxZoom);
  const near = (a: PanZoomView, b: PanZoomView, px = 0.5) =>
    Math.abs(a.x - b.x) < px && Math.abs(a.y - b.y) < px && Math.abs(a.scale / b.scale - 1) < 1e-3;
  /** Whether `box` (in the content's pixels) is drawn within `px` of where it is under `b` when drawn under `a`. */
  const drawnNear = (a: PanZoomView, b: PanZoomView, box: PanZoomBox, px: number) =>
    box.every((v, k) => Math.abs(v * (a.scale - b.scale) + (k % 2 ? a.y - b.y : a.x - b.x)) < px);
  /** The frame's own plate of buttons, in the frame's pixels: it stands over the content, so what is shown keeps clear. */
  const plate = (): PanZoomBox[] => {
    const el = [...frame.children].find((c) => c.getAttribute("data-part") === "controls");
    const over = el?.getBoundingClientRect();
    if (!over || !(over.width > 0 || over.height > 0)) return [];
    const box = frame.getBoundingClientRect();
    const [left, top] = [box.left + frame.clientLeft, box.top + frame.clientTop];
    return [[over.left - left, over.top - top, over.right - left, over.bottom - top]];
  };

  /** The scale last written to `--pan-zoom-scale`, and the wait before the next write (see `RESTYLE`). */
  let written: string | undefined;
  let restyle: ReturnType<typeof setTimeout> | undefined;
  const writeScale = () => {
    if (restyle !== undefined || !alive) return;
    const scale = String(+shown.scale.toFixed(4));
    if (scale === written && content.style.getPropertyValue("--pan-zoom-scale") === scale) return;
    content.style.setProperty("--pan-zoom-scale", (written = scale));
    restyle = setTimeout(() => {
      restyle = undefined;
      writeScale();
    }, RESTYLE);
  };

  /**
   * Draw the view as it now is; `glide`: the frame moved it, so it travels there. `going`: the scale the frame is on
   * its way to by steps of its own (moving in on a thing it follows), told as a glide's end is.
   */
  const draw = (glide?: "step" | "view", going?: number) => {
    shown = own ?? lit ?? fit;
    halted = undefined;
    due = false;
    if (glide) content.dataset.glide = glide;
    else delete content.dataset.glide;
    content.style.transform = viewTransform(shown);
    writeScale();
    const state: PanZoomState = { scale: going ?? shown.scale, fitted: !own };
    if (state.scale === told.scale && state.fitted === told.fitted) return;
    told = state;
    on.onViewChange?.(state);
  };
  /** The reader's view becomes `next`, under the hand that holds the content. */
  const steer = (next: PanZoomView, glide?: "step" | "view") => {
    unchase();
    own = keepInFrame(next, frameSize(), contentSize());
    draw(glide);
  };
  /** The reader's view becomes `next` by the wheel, a key or a button: a hand that holds the content goes on from it. */
  const take = (next: PanZoomView, glide?: "step" | "view") => {
    steer(next, glide);
    regrip();
  };

  /** Where the content is drawn this moment: on its way, while it glides, from the view it left to `shown`. */
  const drawnView = (): PanZoomView => {
    if (!content.dataset.glide || !win) return shown;
    const m = /^matrix(3d)?\(([^)]*)\)$/.exec(win.getComputedStyle(content).transform);
    if (!m) return shown;
    const n = m[2].split(",").map(Number);
    const [scale, x, y] = m[1] ? [n[0], n[12], n[13]] : [n[0], n[4], n[5]];
    if (!finite(scale, x, y) || !(scale > 0)) return shown;
    const at = { x, y, scale };
    return near(at, shown) ? shown : at;
  };
  /** Stop a glide under way where the content is drawn, so a hand that takes the content takes it there. */
  const halt = () => {
    const at = drawnView();
    if (at === shown) return;
    halted = content.dataset.glide === "step" ? "step" : "view";
    shown = at;
    delete content.dataset.glide;
    content.style.transform = viewTransform(at);
  };

  /** The glides under way that move `els`: on them, inside them or on what holds them in the content. */
  const glidesOf = (els: Element[]) => {
    const out = new Set<Animation>();
    const add = (list: Animation[]) => {
      for (const a of list)
        if (a.effect instanceof KeyframeEffect && Number.isFinite(Number(a.effect.getComputedTiming().endTime)))
          if (a.playState === "running" || a.playState === "paused") out.add(a);
    };
    for (const el of els) {
      if (typeof el.getAnimations !== "function") continue;
      add(el.getAnimations({ subtree: true }));
      for (let up = el.parentElement; up && up !== content; up = up.parentElement) add(up.getAnimations());
    }
    return [...out];
  };
  /**
   * Where `el` is drawn, on screen: an SVG group (`g`, `a`) as the box round the shapes it holds, anything else as its
   * own box; none where nothing of it is drawn. Firefox measures a group that holds a looping transform (an arm's
   * swing, a critter at work) as far larger than it is drawn, and by more or less as the loop turns, which would move
   * and zoom the view each time the content changes.
   */
  const drawnBox = (el: Element): PanZoomBox | undefined => {
    if (el.namespaceURI === SVG && (el.localName === "g" || el.localName === "a")) {
      let box: PanZoomBox | undefined;
      for (const child of el.children) {
        const r = drawnBox(child);
        if (r) box = box ? union(box, r) : r;
      }
      return box;
    }
    const r = el.getBoundingClientRect();
    // not drawn (hidden, or a group with nothing in it): it is nowhere
    return r.width === 0 && r.height === 0 ? undefined : [r.left, r.top, r.right, r.bottom];
  };
  /**
   * Whether `el` moves round a loop: an animation without end, running, that moves it (not one that only shows and
   * hides it), on it or on what holds it in the content. A cart on its route, an agent walking one.
   */
  const loops = (el: Element) => {
    for (let up: Element | null = el; up && up !== content; up = up.parentElement) {
      if (typeof KeyframeEffect === "undefined") return false;
      for (const a of typeof up.getAnimations === "function" ? up.getAnimations() : [])
        if (
          a.playState === "running" &&
          a.effect instanceof KeyframeEffect &&
          a.effect.getComputedTiming().iterations === Infinity &&
          a.effect.getKeyframes().some((k) => Object.keys(k).some((p) => !STILL_KEYS.has(p)))
        )
          return true;
    }
    return false;
  };
  /** Whether what `lit` frames moves round a loop (see `loops`): the frame then follows it each frame (see `chase`). */
  let litLoops = false;
  /**
   * While a thing that loops is followed: what carries its id, and which of those loop, as last looked up. Looked up
   * again when the content changes, and at least every `LOOK_AGAIN` ms: a look at an element's animations goes through
   * every animation on the page, which on a busy one costs more than the rest of a frame's follow.
   */
  let lookup: { id: string; els: Element[]; loops: Map<Element, boolean>; at: number } | undefined;
  /** Each spotlight measured gives its glides' end a turn of its own: the one before it is forgotten. */
  let aimed = 0;
  /** Where the spotlit thing is, as a view; none when nothing is spotlit or it is not in the content. */
  const spotlight = (following = false): PanZoomView | undefined => {
    litBox = undefined;
    litLoops = false;
    const id = frame.getAttribute("data-spotlight");
    if (id === null) return (lookup = undefined);
    const now = win?.performance.now() ?? 0;
    const kept = following && lookup?.id === id && now - lookup.at < LOOK_AGAIN ? lookup : undefined;
    const els =
      kept?.els ?? [...content.querySelectorAll("[data-select]")].filter((el) => el.getAttribute("data-select") === id);
    lookup = following ? (kept ?? { id, els, loops: new Map(), at: now }) : undefined;
    const looped = (el: Element) => {
      if (!lookup) return loops(el);
      if (!lookup.loops.has(el)) lookup.loops.set(el, loops(el));
      return lookup.loops.get(el)!;
    };
    // a mover is drawn as several copies, one shown at a time (see IsoTravel): what is framed is the one shown now
    const seen = win ? els.filter((el) => win.getComputedStyle(el).visibility !== "hidden") : els;
    const measured = seen.length > 0 ? seen : els;
    litLoops = measured.some(looped);
    // what is followed is what loops: a label or a button that selects the same id stands where it is, and framed with
    // it the mover would wander off to the frame's edge
    const framed = litLoops ? measured.filter(looped) : measured;
    // where it is going: measured with its glides set aside for the moment (nothing is drawn in between), and found
    // again once they have ended. The page's own CSS transitions and animations are only waited for: WebKit does not
    // put one back as it was (a transition jumps to its end, an animation to its start)
    // (a thing followed each frame is measured where it is drawn: it has no end to aim at)
    const glides = following || typeof KeyframeEffect === "undefined" ? [] : glidesOf(els);
    const css = (a: Animation) =>
      (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) ||
      (typeof CSSAnimation !== "undefined" && a instanceof CSSAnimation);
    const aside = glides
      .filter((a) => !css(a))
      .map((a) => [a.effect as KeyframeEffect, (a.effect as KeyframeEffect).target] as const);
    let box: PanZoomBox | undefined;
    /** What the reader presses to choose it (a label's plate), where it has one. */
    let pressed: PanZoomBox | undefined;
    let origin: DOMRect;
    try {
      for (const [effect] of aside) effect.target = null;
      origin = content.getBoundingClientRect();
      for (const el of els) {
        const r = drawnBox(el);
        if (!r) continue;
        if (!pressed && el.getAttribute("role") === "button") pressed = r;
        if (framed.includes(el)) box = box ? union(box, r) : r;
      }
    } finally {
      for (const [effect, target] of aside) effect.target = target;
    }
    if (glides.length > 0) {
      const turn = ++aimed;
      void Promise.allSettled(glides.map((a) => a.finished)).then(() => turn === aimed && follow());
    }
    // measured through the transform as it is this moment (mid-glide too), then taken back out of it
    const live = content.offsetWidth > 0 && origin.width > 0 ? origin.width / content.offsetWidth : shown.scale;
    if (!box || !(live > 0)) return undefined;
    const inContent = (on: PanZoomBox) =>
      on.map((v, k) => (v - (k % 2 ? origin.top : origin.left)) / live) as PanZoomBox;
    const [l, t, r, b] = (litBox = inContent(box));
    const at = frameSize();
    const view = spotlightView([(l + r) / 2, (t + b) / 2], at, fit, [r - l, b - t]);
    // too large to show whole even at the fit (it reaches out of the content): what the reader chose it by is kept
    // in the frame, clear of the frame's buttons
    const room = (k: 0 | 1) => (k ? b - t : r - l) * view.scale <= at[k] - 2 * MARGIN + 0.5;
    if (!pressed || (room(0) && room(1))) return view;
    const drawn = inContent(pressed).map((v, k) => v * view.scale + (k % 2 ? view.y : view.x)) as PanZoomBox;
    return revealView(view, drawn, at, MARGIN, plate());
  };

  /** Fit again, and find the spotlight again; draw only what has moved (`drift`: the spotlit thing, by more than a little). */
  const measure = (drift = false, following = false) => {
    const [frameAt, contentAt] = [frameSize(), contentSize()];
    // hidden (a closed Collapsible), or not laid out yet: nothing to fit to, and the view is kept as it is. So too in a
    // closed <details>, which keeps the frame's size but does not draw it (content-visibility: hidden)
    const sized = frameAt[0] > 0 && frameAt[1] > 0 && contentAt[0] > 0 && contentAt[1] > 0;
    if (!sized || frame.checkVisibility?.() === false) {
      unseen = true;
      shut = sized;
      unchase();
      return;
    }
    shut = false;
    // drawn for the first time, or again: no glide into it, from a view nobody saw
    const snap = unseen;
    unseen = false;
    fit = fitView(frameAt, contentAt);
    lit = spotlight(following);
    // the reader's view, held where a strip of the content is still in the frame: content that shrank (a line that
    // lost stations) does not leave it looking at nothing
    if (own) own = keepInFrame(own, frameAt, contentAt);
    // what is spotlit moves round a loop: followed each frame, while it does
    if (!own && lit && litLoops) return chase(snap);
    const stopped = following && chased !== undefined;
    unchase();
    // it has just stopped looping: looked at once more in the next frame, as a still thing, for where it comes to rest
    // (Firefox, motion reduced, draws it at its still place a frame after its loop has gone; a glide is aimed at then)
    if (stopped) follow();
    const kept = drift && !own && lit && litBox ? drawnNear(lit, shown, litBox, DRIFT) : near(own ?? lit ?? fit, shown);
    if (!snap && !halted && kept) return;
    // a hand holds the content: it is not moved from under it (a drag would take it from where it was held)
    if (!snap && pointers.size > 0) {
      due = true;
      return;
    }
    draw(own || snap ? undefined : "view");
  };
  /**
   * Following a spotlit thing that moves round a loop, which no glide can keep up with: `frame`, the next frame asked
   * for; `scale`, chosen once from its size (for the fit it was chosen at, and the `id` spotlit); `from` and `start`, the
   * view it moves in from and when, eased into the follow over `CHASE` ms. None while nothing that loops is spotlit.
   */
  let chased: { frame: number; id: string; scale: number; fit: number; from?: PanZoomView; start: number } | undefined;
  /** Whether any of the frame is on screen: one scrolled out of sight follows nothing (see `sight`). */
  let inSight = true;
  /**
   * Shown again (a Collapsible opened) while last said to be out of sight: the frame is drawn on the thing at once, and
   * asked about again. If its first answer is that it is in sight, the follow starts there, without a glide.
   */
  let asking = false;
  const unchase = () => {
    if (chased?.frame) win?.cancelAnimationFrame(chased.frame);
    chased = undefined;
  };
  /** The view on the spotlit thing (`lit`, `litBox`) as it is drawn this frame, centred at the scale chosen for it. */
  const chase = (snap: boolean) => {
    if (!win || !lit || !litBox) return;
    const [fw, fh] = frameSize();
    const [l, t, r, b] = litBox;
    const centred = (scale: number): PanZoomView => ({
      scale,
      x: fw / 2 - ((l + r) / 2) * scale,
      y: fh / 2 - ((t + b) / 2) * scale,
    });
    // nobody sees it: no frame is spent on it, and it moves in on the thing again once it is in sight
    if (!inSight) {
      unchase();
      // drawn again at a size (a Collapsible opened): the IntersectionObserver tells only once that frame is painted,
      // so it is drawn on the thing now, and the observer asked again, so that it tells either way (see `sight`)
      if (snap && sight) {
        lit = centred(lit.scale);
        draw(undefined, lit.scale);
        asking = true;
        sight.unobserve(frame);
        sight.observe(frame);
      }
      return;
    }
    const now = win.performance.now();
    const id = frame.getAttribute("data-spotlight") ?? "";
    // another thing spotlit, or another fit: its scale is chosen again, and the view moves over to it
    if (!chased || chased.fit !== fit.scale || chased.id !== id)
      chased = {
        frame: chased?.frame ?? 0,
        id,
        scale: lit.scale,
        fit: fit.scale,
        from: snap ? undefined : drawnView(),
        start: now,
      };
    const scale = chased.scale;
    let next = centred(scale);
    if (pointers.size > 0) {
      // a hand holds the content: not moved from under it, and moved in on the thing again from there once it lets go
      [chased.from, chased.start] = [shown, now];
    } else {
      const k = chased.from ? (now - chased.start) / CHASE : 1;
      if (chased.from && k < 1) {
        const e = 1 - (1 - Math.max(0, k)) ** 3;
        const { from } = chased;
        next = {
          scale: from.scale + (next.scale - from.scale) * e,
          x: from.x + (next.x - from.x) * e,
          y: from.y + (next.y - from.y) * e,
        };
      } else chased.from = undefined;
      lit = next;
      draw(undefined, scale);
    }
    chased.frame ||= win.requestAnimationFrame(() => {
      if (!chased) return;
      chased.frame = 0;
      // the tab hidden, the frame hidden, the spotlight gone, the view taken, the thing stopped: measure says
      if (alive && !own && !doc.hidden && inSight && frame.hasAttribute("data-spotlight")) measure(true, true);
      else unchase();
    });
  };
  /** Measure again in the next frame, once: what the spotlit thing does there (a glide, a move) is known by then. */
  let soon = 0;
  const follow = () => {
    // a thing followed each frame is measured then anyway
    if (soon || !alive || !win || chased) return;
    soon = win.requestAnimationFrame(() => {
      soon = 0;
      if (alive && !own && frame.hasAttribute("data-spotlight")) measure(true);
    });
  };

  const zoomBy = (factor: number, glide?: "step") => {
    const [fw, fh] = frameSize();
    take(zoomAbout(shown, [fw / 2, fh / 2], factor, range()), glide);
  };
  const toFit = () => {
    if (!own) return;
    own = undefined;
    // the spotlight may have moved while the view was the reader's
    lit = spotlight();
    if (lit && litLoops) chase(false);
    else draw("view");
    regrip();
  };

  const inFrame = (event: { clientX: number; clientY: number }): PanZoomPoint => {
    const box = frame.getBoundingClientRect();
    return [event.clientX - box.left - frame.clientLeft, event.clientY - box.top - frame.clientTop];
  };
  const onControls = (target: EventTarget | null) =>
    target instanceof Element && frame.contains(target) && target.closest("[data-part=controls]") !== null;

  // not passive: the page must not scroll or zoom under the frame
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    halt();
    // a wheel that counts lines or pages, as a mouse's may
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
    if (event.ctrlKey || event.metaKey) take(zoomAbout(shown, inFrame(event), wheelZoom(event.deltaY * unit), range()));
    else take(panBy(shown, -event.deltaX * unit, -event.deltaY * unit));
  };

  /** The pointers that are down in the frame, where each is now. */
  const pointers = new Map<number, PanZoomPoint>();
  /**
   * What the pointers that are down started from: one drags, two pinch (a third only rests). `moving`: the press
   * has become a drag, and the grip follows every move.
   */
  let grip: { ids: number[]; at: PanZoomPoint[]; view: PanZoomView; moving: boolean } | undefined;
  let dragged = false;
  let forget: ReturnType<typeof setTimeout> | undefined;
  const hold = () => {
    const ids = [...pointers.keys()].slice(0, 2);
    // a second finger, or one lifted from a pinch, carries on from the view as it is: nothing jumps. A press that has
    // been a drag goes on as one, at once
    grip = ids.length ? { ids, at: ids.map((id) => pointers.get(id)!), view: shown, moving: dragged } : undefined;
  };
  /** The view moved by something else (the wheel, a key): the hand goes on from it, from where it is now. */
  const regrip = () => {
    if (!grip) return;
    grip.at = grip.ids.map((id) => pointers.get(id)!);
    grip.view = shown;
  };
  const spread = ([a, b]: PanZoomPoint[]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const capture = (id: number) => {
    try {
      frame.setPointerCapture(id);
    } catch {
      // a pointer that is already gone: the drag ends at its pointerup, as without capture
    }
  };
  const down = (event: PointerEvent) => {
    if ((event.pointerType === "mouse" && event.button !== 0) || onControls(event.target)) return;
    clearTimeout(forget);
    if (pointers.size === 0) dragged = false;
    // a press on content that glides holds it where it is
    halt();
    pointers.set(event.pointerId, inFrame(event));
    hold();
    if (grip && (grip.moving || grip.ids.length > 1)) for (const id of grip.ids) capture(id);
  };
  const move = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, inFrame(event));
    if (!grip?.ids.includes(event.pointerId)) return;
    const { at, view } = grip;
    const now = grip.ids.map((id) => pointers.get(id)!);
    const two = now.length === 2;
    // where the hand is: one finger, or the point between two
    const [dx, dy] = two
      ? [(now[0][0] + now[1][0] - at[0][0] - at[1][0]) / 2, (now[0][1] + now[1][1] - at[0][1] - at[1][1]) / 2]
      : [now[0][0] - at[0][0], now[0][1] - at[0][1]];
    // a press is a drag (and its click is swallowed) once the hand has moved PAN_ZOOM_DRAG, or two fingers have
    // spread or closed by that: less is the jitter of fingers at rest, and the press is still a click. Measured from
    // where they pressed, so a drag or a pinch starts no later than that
    if (!grip.moving) {
      if (!isDrag(dx, dy) && !(two && isDrag(spread(now) - spread(at), 0))) return;
      grip.moving = dragged = true;
      capture(event.pointerId);
      frame.dataset.dragging = "";
    }
    // a glide that a key or a button set off under the hand (Fit, a zoom step) stops where it is drawn, and the hand
    // carries the content on from there rather than from where the glide was going
    let from = view;
    if (content.dataset.glide) {
      halt();
      from = grip.view = shown;
    }
    steer(two ? pinchView(from, [at[0], at[1]], [now[0], now[1]], range()) : panBy(from, dx, dy));
  };
  const up = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    hold();
    if (pointers.size > 0) return;
    delete frame.dataset.dragging;
    // only a click: the glide it held goes on
    if ((halted || due) && !dragged) draw(halted ?? (own ? undefined : "view"));
    // a drag the content shrank under after its last move: the view held in the frame for it is drawn now
    else if (due) draw();
    // the click of this press comes before any timer: a drag that ends in none (the pointer was cancelled) is forgotten
    forget = setTimeout(() => (dragged = false));
  };
  // the click that ends a drag is not a choice of what lies under it. One on the controls is not that click (a press
  // there is no part of a drag): another pointer, or a key, pressing Fit or a zoom button while a hand drags
  const swallow = (event: MouseEvent) => {
    if (!dragged || onControls(event.target)) return;
    dragged = false;
    event.stopPropagation();
    event.preventDefault();
  };

  const press = (event: MouseEvent) => {
    const button = event.target instanceof Element ? event.target.closest("[data-zoom]") : null;
    if (!button || !frame.contains(button) || !onControls(button)) return;
    const zoom = button.getAttribute("data-zoom");
    if (zoom === "in") zoomBy(PAN_ZOOM_STEP, "step");
    else if (zoom === "out") zoomBy(1 / PAN_ZOOM_STEP, "step");
    else if (zoom === "fit") toFit();
  };

  const ARROWS: Record<string, PanZoomPoint> = {
    ArrowLeft: [PAN_ZOOM_NUDGE, 0],
    ArrowRight: [-PAN_ZOOM_NUDGE, 0],
    ArrowUp: [0, PAN_ZOOM_NUDGE],
    ArrowDown: [0, -PAN_ZOOM_NUDGE],
  };
  let keyed = false;
  let unkey: ReturnType<typeof setTimeout> | undefined;
  const key = (event: KeyboardEvent) => {
    keyed = true;
    clearTimeout(unkey);
    unkey = setTimeout(() => (keyed = false));
    // on the controls the keyboard moves the view; inside the content the keys are the content's own
    if (!onControls(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    const arrow = Object.hasOwn(ARROWS, event.key) ? ARROWS[event.key] : undefined;
    if (arrow) take(panBy(shown, arrow[0], arrow[1]), "step");
    else if (event.key === "+" || event.key === "=") zoomBy(PAN_ZOOM_STEP, "step");
    else if (event.key === "-" || event.key === "−") zoomBy(1 / PAN_ZOOM_STEP, "step");
    else if (event.key === "0") toFit();
    else return;
    event.preventDefault();
  };
  // A browser scrolls a clipped box to what takes focus in it; the frame moves its view instead.
  const unscroll = () => {
    if (frame.scrollLeft !== 0) frame.scrollLeft = 0;
    if (frame.scrollTop !== 0) frame.scrollTop = 0;
  };
  // Only on a key: focus that follows something moving (a crate, with preventScroll) does not move the view.
  const reveal = (event: FocusEvent) => {
    unscroll();
    if (!keyed || !(event.target instanceof Element) || !content.contains(event.target)) return;
    const box = frame.getBoundingClientRect();
    const [left, top] = [box.left + frame.clientLeft, box.top + frame.clientTop];
    const inside = (r: DOMRect): PanZoomBox => [r.left - left, r.top - top, r.right - left, r.bottom - top];
    // measured as it is drawn this moment, and looked for where the view is going: a glide under way (a spotlight,
    // Fit) that would take it out of sight is turned to keep it in, and one that keeps it in sight goes on
    const at = drawnView();
    const k = shown.scale / at.scale;
    const [l, t, r, b] = inside(event.target.getBoundingClientRect());
    const there: PanZoomBox = [
      (l - at.x) * k + shown.x,
      (t - at.y) * k + shown.y,
      (r - at.x) * k + shown.x,
      (b - at.y) * k + shown.y,
    ];
    const next = revealView(shown, there, frameSize(), MARGIN, plate());
    if (next !== shown) take(next, "step");
  };

  const doc = frame.ownerDocument;
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => measure());
  sizes?.observe(frame);
  sizes?.observe(content);
  // What happens in the content while something is spotlit: the thing comes into it, moves or sets off.
  const moves = new MutationObserver((records) => {
    if (!records.some((r) => r.target !== content)) return;
    lookup = undefined;
    follow();
  });
  const watch = () => {
    if (frame.hasAttribute("data-spotlight"))
      moves.observe(content, { subtree: true, childList: true, attributes: true });
    else moves.disconnect();
  };
  const marks = new MutationObserver(() => {
    watch();
    measure();
    // and again once the update that spotlit it has set it going (a crate sent on in the same render)
    follow();
  });
  marks.observe(frame, { attributes: true, attributeFilter: ["data-spotlight"] });

  frame.addEventListener("wheel", wheel, { passive: false });
  frame.addEventListener("pointerdown", down);
  frame.addEventListener("pointermove", move);
  // on the document: a press let go outside the frame, before it was a drag and captured (a click that wandered off
  // its edge), still ends
  doc.addEventListener("pointerup", up, true);
  doc.addEventListener("pointercancel", up, true);
  frame.addEventListener("click", swallow, true);
  frame.addEventListener("click", press);
  frame.addEventListener("focusin", reveal);
  frame.addEventListener("scroll", unscroll);
  doc.addEventListener("keydown", key, true);
  // a tab hidden follows nothing; shown again, it moves in on where the thing is now
  const tab = () => (doc.hidden ? unchase() : frame.hasAttribute("data-spotlight") && measure());
  doc.addEventListener("visibilitychange", tab);
  // and so does a frame scrolled out of sight (a panel far down a page)
  const sight =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          const now = entries[entries.length - 1].isIntersecting;
          // shown in sight: the frame drawn on the thing is followed from there. Shown out of sight (below the fold),
          // it moves in on it once scrolled in, as from any view the reader comes back to
          const reopened = asking;
          asking = false;
          if (now === inSight) return;
          inSight = now;
          if (!now) unchase();
          // or shown again while nothing could be measured (no size, or not drawn): drawn as it now is, at once
          else if (unseen || frame.hasAttribute("data-spotlight")) {
            if (reopened) unseen = true;
            measure();
          }
        });
  sight?.observe(frame);
  // a <details> round the frame opened or closed (or a `hidden="until-found"` box shown): the frame keeps its size, so
  // nothing else says so before it is painted (the IntersectionObserver tells after). Measured now, it is drawn as it is
  // from that first frame. Not a <dialog> or a `hidden` box shown from no size: the ResizeObserver measures that, once
  // the loops in it are on the page's clock (measured before, a mover is found where its loop starts). And looked at
  // again as the next frame starts, before it is painted: Firefox, opened by a click between frames, moves what loops
  // in what it did not draw only then (found where it stood when it was hidden)
  let reshown = 0;
  const opens = new MutationObserver((records) => {
    if ((unseen && !shut) || !records.some((r) => r.target !== frame && r.target.contains(frame))) return;
    const opened = shut;
    measure();
    if (!opened || shut || reshown || !win) return;
    reshown = win.requestAnimationFrame(() => {
      reshown = 0;
      if (!alive) return;
      unseen = true;
      measure();
    });
  });
  opens.observe(doc, { subtree: true, attributes: true, attributeFilter: ["open", "hidden"] });
  // motion reduced or let go again: what is spotlit stops looping (framed where it stands) or sets off round its loop
  // with no change in the content to tell
  const calm = typeof win?.matchMedia === "function" ? win.matchMedia("(prefers-reduced-motion: reduce)") : undefined;
  const recalm = () => frame.hasAttribute("data-spotlight") && follow();
  calm?.addEventListener?.("change", recalm);
  watch();
  measure();
  if (frame.hasAttribute("data-spotlight")) follow();
  return () => {
    alive = false;
    frame.removeEventListener("wheel", wheel);
    frame.removeEventListener("pointerdown", down);
    frame.removeEventListener("pointermove", move);
    doc.removeEventListener("pointerup", up, true);
    doc.removeEventListener("pointercancel", up, true);
    frame.removeEventListener("click", swallow, true);
    frame.removeEventListener("click", press);
    frame.removeEventListener("focusin", reveal);
    frame.removeEventListener("scroll", unscroll);
    doc.removeEventListener("keydown", key, true);
    doc.removeEventListener("visibilitychange", tab);
    calm?.removeEventListener?.("change", recalm);
    unchase();
    clearTimeout(forget);
    clearTimeout(unkey);
    clearTimeout(restyle);
    if (soon) win?.cancelAnimationFrame(soon);
    if (reshown) win?.cancelAnimationFrame(reshown);
    sizes?.disconnect();
    sight?.disconnect();
    marks.disconnect();
    moves.disconnect();
    opens.disconnect();
    delete frame.dataset.dragging;
    delete content.dataset.glide;
    content.style.transform = "";
    content.style.removeProperty("--pan-zoom-scale");
  };
}
