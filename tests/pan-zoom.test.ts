// @vitest-environment jsdom
// The pan and zoom frame: the arithmetic of a view (fit, zoom about a point, pinch, spotlight, reveal), the controls'
// markup, and the controller that reads the gestures, in a document with the layout jsdom lacks.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PAN_ZOOM,
  PAN_ZOOM_DRAG,
  PAN_ZOOM_NUDGE,
  PAN_ZOOM_START,
  PAN_ZOOM_STEP,
  attachPanZoom,
  fitView,
  isDrag,
  keepInFrame,
  panBy,
  panZoomControls,
  pinchView,
  revealView,
  spotlightView,
  viewTransform,
  wheelZoom,
  zoomAbout,
  zoomPercent,
  zoomRange,
  type PanZoomHandlers,
  type PanZoomPoint,
  type PanZoomState,
  type PanZoomView,
} from "../src/core/ui/pan-zoom";
import { toHtml } from "../src/core/vnode";

/** The point of the content that `view` draws at `point` of the frame. */
const under = (view: PanZoomView, [x, y]: PanZoomPoint): PanZoomPoint => [
  (x - view.x) / view.scale,
  (y - view.y) / view.scale,
];

describe("the arithmetic of a view", () => {
  it("fitView shows all of the content, centred", () => {
    // wider than the frame: the width decides, and it is centred down the frame
    expect(fitView([400, 300], [800, 200])).toEqual({ scale: 0.5, x: 0, y: 100 });
    // taller: the height decides
    expect(fitView([400, 300], [200, 600])).toEqual({ scale: 0.5, x: 150, y: 0 });
    // exactly the frame's shape
    expect(fitView([400, 300], [800, 600])).toEqual({ scale: 0.5, x: 0, y: 0 });
  });
  it("fitView enlarges a small drawing, but no more than twice unless told", () => {
    const wide = fitView([400, 300], [300, 100]);
    expect(wide.scale).toBeCloseTo(4 / 3, 10);
    expect(wide.x).toBeCloseTo(0, 10);
    expect(wide.y).toBeCloseTo(150 - 200 / 3, 10);
    expect(fitView([400, 300], [40, 30])).toEqual({ scale: 2, x: 160, y: 120 });
    expect(fitView([400, 300], [40, 30], 1)).toEqual({ scale: 1, x: 180, y: 135 });
  });
  it("fitView leaves the content as it lies when there is nothing to measure, and never makes a NaN", () => {
    const lies = { x: 0, y: 0, scale: 1 };
    for (const [frame, content] of [
      [
        [0, 0],
        [800, 600],
      ],
      [
        [400, 300],
        [0, 0],
      ],
      [
        [400, 300],
        [NaN, 600],
      ],
      [
        [Infinity, 300],
        [800, 600],
      ],
      [
        [-400, 300],
        [800, 600],
      ],
    ] as [[number, number], [number, number]][])
      expect(fitView(frame, content)).toEqual(lies);
    expect(fitView([400, 300], [800, 600], NaN)).toEqual(lies);
  });

  it("zoomRange runs from half the fitted size to the most allowed, or to the fit where that is larger", () => {
    expect(zoomRange({ x: 0, y: 0, scale: 0.5 })).toEqual([0.25, 6]);
    expect(zoomRange({ x: 0, y: 0, scale: 0.5 }, 3)).toEqual([0.25, 3]);
    expect(zoomRange({ x: 0, y: 0, scale: 2 }, 1.5)).toEqual([1, 2]);
    // a limit that is not one falls back to the default
    expect(zoomRange({ x: 0, y: 0, scale: 0.5 }, NaN)).toEqual([0.25, 6]);
    expect(zoomRange({ x: 0, y: 0, scale: 0.5 }, 0)).toEqual([0.25, 6]);
    expect(zoomRange({ x: 0, y: 0, scale: NaN })).toEqual([0.5, 6]);
  });

  it("zoomAbout keeps what is under the point under it", () => {
    const view = { x: 30, y: -12, scale: 0.8 };
    for (const point of [
      [0, 0],
      [200, 150],
      [399, 10],
    ] as PanZoomPoint[])
      for (const factor of [1.3, 1 / 1.3, 4, 0.1]) {
        const next = zoomAbout(view, point, factor);
        expect(next.scale).toBeCloseTo(0.8 * factor, 10);
        expect(under(next, point)[0]).toBeCloseTo(under(view, point)[0], 8);
        expect(under(next, point)[1]).toBeCloseTo(under(view, point)[1], 8);
      }
  });
  it("zoomAbout stops at the range, still about the point, and ignores a factor that is not one", () => {
    const view = { x: 30, y: -12, scale: 1 };
    const most = zoomAbout(view, [100, 100], 50, [0.5, 6]);
    expect(most.scale).toBe(6);
    expect(under(most, [100, 100])[0]).toBeCloseTo(under(view, [100, 100])[0], 8);
    expect(zoomAbout(view, [100, 100], 0.001, [0.5, 6]).scale).toBe(0.5);
    // at the limit already: nothing moves
    expect(zoomAbout(most, [10, 10], 2, [0.5, 6])).toEqual(most);
    for (const factor of [0, -1, NaN, Infinity]) expect(zoomAbout(view, [100, 100], factor)).toBe(view);
    expect(zoomAbout(view, [NaN, 100], 2)).toBe(view);
  });

  it("panBy moves the view, and not by a NaN", () => {
    expect(panBy({ x: 5, y: 6, scale: 2 }, -10, 4)).toEqual({ x: -5, y: 10, scale: 2 });
    const view = { x: 5, y: 6, scale: 2 };
    expect(panBy(view, NaN, 4)).toBe(view);
  });

  it("pinchView enlarges by how far two fingers spread, about the point between them", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const spread = pinchView(
      view,
      [
        [100, 100],
        [200, 100],
      ],
      [
        [50, 100],
        [250, 100],
      ],
    );
    expect(spread.scale).toBe(2);
    // the point between the fingers has not moved
    expect(under(spread, [150, 100])).toEqual([150, 100]);
  });
  it("pinchView carries the view with the fingers, and holds to the range", () => {
    const view = { x: 10, y: 20, scale: 1 };
    const carried = pinchView(
      view,
      [
        [100, 100],
        [200, 100],
      ],
      [
        [130, 140],
        [230, 140],
      ],
    );
    expect(carried).toEqual({ x: 40, y: 60, scale: 1 });
    const both = pinchView(
      view,
      [
        [100, 100],
        [200, 100],
      ],
      [
        [100, 150],
        [400, 150],
      ],
      [0.5, 2],
    );
    expect(both.scale).toBe(2);
    // what was between the fingers is between them still
    expect(under(both, [250, 150])).toEqual(under(view, [150, 100]));
    // two fingers on one point say nothing about scale
    const one: [PanZoomPoint, PanZoomPoint] = [
      [100, 100],
      [100, 100],
    ];
    expect(
      pinchView(view, one, [
        [90, 100],
        [130, 100],
      ]).scale,
    ).toBe(1);
  });

  it("wheelZoom zooms in for a wheel turned up, out for down, and holds a mouse's notch to about a third", () => {
    expect(wheelZoom(0)).toBe(1);
    expect(wheelZoom(-5)).toBeGreaterThan(1);
    expect(wheelZoom(5)).toBeLessThan(1);
    expect(wheelZoom(-5) * wheelZoom(5)).toBeCloseTo(1, 10);
    expect(wheelZoom(-120)).toBeCloseTo(Math.exp(0.3), 10);
    expect(wheelZoom(1000)).toBeCloseTo(Math.exp(-0.3), 10);
    expect(wheelZoom(NaN)).toBe(1);
  });

  it("isDrag: a press that wandered less than a few pixels is still a click", () => {
    expect(PAN_ZOOM_DRAG).toBe(4);
    expect(isDrag(0, 0)).toBe(false);
    expect(isDrag(2, 3)).toBe(false);
    expect(isDrag(4, 0)).toBe(true);
    expect(isDrag(-3, -3)).toBe(true);
    expect(isDrag(5, 5, 10)).toBe(false);
  });

  it("spotlightView puts the point in the middle of the frame, closer than the fit and no closer than twice life size", () => {
    const fit = fitView([400, 300], [1600, 1200]);
    const lit = spotlightView([1000, 300], [400, 300], fit);
    expect(lit.scale).toBeCloseTo(0.625, 10);
    expect(under(lit, [200, 150])[0]).toBeCloseTo(1000, 8);
    expect(under(lit, [200, 150])[1]).toBeCloseTo(300, 8);
    // a drawing that fits near its own size is not enlarged past twice it
    expect(spotlightView([10, 10], [400, 300], { x: 0, y: 0, scale: 1 }).scale).toBe(2);
    // one already enlarged to fit is not made smaller for a spotlight
    expect(spotlightView([10, 10], [400, 300], { x: 0, y: 0, scale: 3 }).scale).toBe(3);
    expect(spotlightView([NaN, 10], [400, 300], fit)).toBe(fit);
  });

  it("spotlightView, given the thing's size, frames all of it: as much nearer as fits, a small thing still 2.5 times", () => {
    // the case reported: a 700×400 frame round a scene fitted at 0.8, a belt group 640 px long in the content's own
    // pixels: at 2.5 times the fit (2) its middle filled the frame and its label's button stood above it
    const fit = { x: 0, y: 40, scale: 0.8 };
    const lit = spotlightView([500, 200], [700, 400], fit, [640, 120]);
    expect(lit.scale).toBeCloseTo((700 - 16) / 640, 10);
    const [l, t] = [500 - 320, 200 - 60].map((v, k) => v * lit.scale + [lit.x, lit.y][k]);
    const [r, b] = [500 + 320, 200 + 60].map((v, k) => v * lit.scale + [lit.x, lit.y][k]);
    expect(l).toBeCloseTo(8, 8);
    expect(r).toBeCloseTo(692, 8);
    expect(t).toBeGreaterThan(8);
    expect(b).toBeLessThan(392);
    // tall rather than wide: the height decides
    expect(spotlightView([500, 200], [700, 400], fit, [100, 300]).scale).toBeCloseTo((400 - 16) / 300, 10);
    // a small thing: 2.5 times the fit, as without a size
    expect(spotlightView([500, 200], [700, 400], fit, [40, 30])).toEqual(spotlightView([500, 200], [700, 400], fit));
    expect(spotlightView([500, 200], [700, 400], fit, [40, 30]).scale).toBeCloseTo(2, 10);
    // larger than the frame even at the fit: never smaller than the fit
    expect(spotlightView([500, 200], [700, 400], fit, [2000, 900]).scale).toBe(0.8);
    // a size that says nothing (none, zero, not a number) is a point
    for (const size of [
      [0, 0],
      [NaN, 10],
      [-5, 10],
    ] as [number, number][])
      expect(spotlightView([500, 200], [700, 400], fit, size).scale).toBeCloseTo(2, 10);
  });

  it("revealView moves the least that brings a box into the frame, and nothing when it is in it", () => {
    const view = { x: 0, y: 0, scale: 1 };
    expect(revealView(view, [20, 20, 60, 40], [400, 300])).toBe(view);
    // off the right: its right edge comes to the margin
    expect(revealView(view, [380, 20, 460, 40], [400, 300])).toEqual({ x: -68, y: 0, scale: 1 });
    // off the top left
    expect(revealView(view, [-50, -30, -10, -10], [400, 300])).toEqual({ x: 58, y: 38, scale: 1 });
    // off the bottom, with a margin of its own
    expect(revealView(view, [20, 290, 60, 330], [400, 300], 0)).toEqual({ x: 0, y: -30, scale: 1 });
    // wider than the frame: its start shows
    expect(revealView(view, [100, 20, 700, 40], [400, 300])).toEqual({ x: -92, y: 0, scale: 1 });
    expect(revealView(view, [NaN, 20, 60, 40], [400, 300])).toBe(view);
  });
  it("revealView brings a box out from under what the frame draws over its content, the least way that keeps it in", () => {
    const view = { x: 0, y: 0, scale: 1 };
    const plate: [number, number, number, number] = [450, 310, 592, 342];
    // in the frame, but under the plate in its bottom right corner: up, to the margin above it
    const up = revealView(view, [500, 300, 590, 340], [600, 350], 8, [plate]);
    expect(up).toEqual({ x: 0, y: -38, scale: 1 });
    // off the bottom right first: brought in, then up from under the plate
    expect(revealView(view, [560, 330, 640, 380], [600, 350], 8, [plate])).toEqual({ x: -48, y: -78, scale: 1 });
    // too tall to go above it in the frame: left of it instead
    expect(revealView(view, [480, 20, 560, 330], [600, 350], 8, [plate])).toEqual({ x: -118, y: 0, scale: 1 });
    // clear of it already, or nothing to keep clear of: as before
    expect(revealView(view, [20, 300, 60, 340], [600, 350], 8, [plate])).toBe(view);
    expect(revealView(view, [500, 300, 590, 340], [600, 350], 8, [])).toBe(view);
    expect(revealView(view, [500, 300, 590, 340], [600, 350], 8, [[NaN, 0, 0, 0]])).toBe(view);
  });

  it("keepInFrame leaves a strip of the content in the frame however far it is dragged", () => {
    const view = { x: 0, y: 0, scale: 1 };
    expect(keepInFrame(view, [400, 300], [800, 600])).toBe(view);
    // dragged off the right and the bottom: 32 px of it stay
    expect(keepInFrame({ x: 900, y: 900, scale: 1 }, [400, 300], [800, 600])).toEqual({ x: 368, y: 268, scale: 1 });
    // off the left and the top, at half size: the content is 400 × 300 on screen
    expect(keepInFrame({ x: -900, y: -900, scale: 0.5 }, [400, 300], [800, 600])).toEqual({
      x: 32 - 400,
      y: 32 - 300,
      scale: 0.5,
    });
    // something smaller than the strip stays whole
    expect(keepInFrame({ x: -50, y: 0, scale: 1 }, [400, 300], [10, 10])).toEqual({ x: 0, y: 0, scale: 1 });
    // nothing measured yet: left where it is
    const adrift = { x: 900, y: 900, scale: 1 };
    expect(keepInFrame(adrift, [0, 0], [0, 0])).toBe(adrift);
    expect(keepInFrame({ x: NaN, y: 0, scale: 1 }, [400, 300], [800, 600])).toEqual(view);
  });

  it("viewTransform and zoomPercent write a view without a NaN", () => {
    expect(viewTransform({ x: 12.3456, y: -7, scale: 0.82716 })).toBe("translate(12.35px, -7px) scale(0.8272)");
    expect(viewTransform({ x: NaN, y: Infinity, scale: NaN })).toBe("translate(0px, 0px) scale(1)");
    expect(viewTransform({ x: 0, y: 0, scale: 0 })).toBe("translate(0px, 0px) scale(1)");
    expect(zoomPercent(0.8272)).toBe("83%");
    expect(zoomPercent(2)).toBe("200%");
    expect(zoomPercent(NaN)).toBe("100%");
  });
});

describe("panZoomControls", () => {
  const draw = (state: PanZoomState) => {
    const el = document.createElement("div");
    el.innerHTML = toHtml(panZoomControls(state));
    return el.firstElementChild!;
  };
  it("draws the scale and three native buttons, each named", () => {
    const controls = draw({ scale: 1.25, fitted: false });
    expect(controls.getAttribute("data-part")).toBe("controls");
    expect(controls.getAttribute("role")).toBe("group");
    expect(controls.getAttribute("aria-label")).toBe("View");
    expect(controls.querySelector("[data-part=zoom]")!.textContent).toBe("125%");
    const buttons = [...controls.querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("data-zoom"))).toEqual(["out", "in", "fit"]);
    expect(buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Zoom out", "Zoom in", "Fit"]);
    expect(buttons.every((b) => b.getAttribute("type") === "button")).toBe(true);
  });
  it("Fit says it does nothing while the frame has the view, and stays focusable", () => {
    const fit = (state: PanZoomState) => draw(state).querySelector("[data-zoom=fit]")!;
    expect(fit(PAN_ZOOM_START).getAttribute("aria-disabled")).toBe("true");
    expect(fit(PAN_ZOOM_START).hasAttribute("disabled")).toBe(false);
    expect(fit({ scale: 1, fitted: false }).hasAttribute("aria-disabled")).toBe(false);
  });
});

/* ── The controller ──────────────────────────────────────────────────────── */

const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const box = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

/**
 * A frame with the layout jsdom does not have: 400 × 300 at the page's (100, 50), holding content 800 × 600 at its own
 * size, with its controls. What is inside the content measures through the content's transform, as in a browser.
 */
function stage(handlers: PanZoomHandlers = {}, { content: size = [800, 600] as [number, number] } = {}) {
  const resizes: (() => void)[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  const frame = document.body.appendChild(document.createElement("div"));
  const content = frame.appendChild(document.createElement("div"));
  content.setAttribute("data-part", "content");
  content.className = PAN_ZOOM.content;
  const controls = frame.appendChild(document.createElement("div"));
  controls.outerHTML = toHtml(panZoomControls(PAN_ZOOM_START));
  const sizes = { frame: [400, 300], content: size };
  const view = (): PanZoomView => {
    // jsdom writes a translate whose y is 0 as its x alone
    const m = /^translate\(([^,]+)px(?:, (.+)px)?\) scale\((.+)\)$/.exec(content.style.transform);
    return m ? { x: +m[1], y: +(m[2] ?? 0), scale: +m[3] } : { x: 0, y: 0, scale: 1 };
  };
  Object.defineProperties(frame, {
    clientWidth: { get: () => sizes.frame[0] },
    clientHeight: { get: () => sizes.frame[1] },
  });
  frame.getBoundingClientRect = () => box(100, 50, sizes.frame[0], sizes.frame[1]);
  Object.defineProperties(content, {
    offsetWidth: { get: () => sizes.content[0] },
    offsetHeight: { get: () => sizes.content[1] },
  });
  content.getBoundingClientRect = () => {
    const v = view();
    return box(100 + v.x, 50 + v.y, sizes.content[0] * v.scale, sizes.content[1] * v.scale);
  };
  /** Something in the content, at `at` and `size` of the content's own pixels: a station, a critter. */
  const thing = (select: string, at: PanZoomPoint, size: PanZoomPoint = [40, 40], tag = "button") => {
    const el = content.appendChild(document.createElement(tag));
    el.setAttribute("data-select", select);
    el.getBoundingClientRect = () => {
      const v = view();
      return box(100 + v.x + at[0] * v.scale, 50 + v.y + at[1] * v.scale, size[0] * v.scale, size[1] * v.scale);
    };
    return el;
  };
  const states: PanZoomState[] = [];
  const button = (zoom: string) => frame.querySelector<HTMLElement>(`[data-zoom=${zoom}]`)!;
  const attach = () => {
    const off = attachPanZoom(frame, {
      get maxZoom() {
        return handlers.maxZoom;
      },
      // as a shell does: the controls are drawn again from what the controller says
      onViewChange: (state) => {
        states.push(state);
        if (state.fitted) button("fit").setAttribute("aria-disabled", "true");
        else button("fit").removeAttribute("aria-disabled");
        handlers.onViewChange?.(state);
      },
    });
    disposers.push(off);
    return off;
  };
  /** A pointer event at a point of the frame. */
  const pointer = (type: string, id: number, [x, y]: PanZoomPoint, target: Element = content, init: object = {}) => {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: 100 + x,
      clientY: 50 + y,
      button: 0,
      ...init,
    });
    Object.defineProperties(event, { pointerId: { value: id }, pointerType: { value: "mouse" } });
    target.dispatchEvent(event);
    return event;
  };
  const wheel = ([x, y]: PanZoomPoint, init: WheelEventInit) => {
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      clientX: 100 + x,
      clientY: 50 + y,
      ...init,
    });
    content.dispatchEvent(event);
    return event;
  };
  const keydown = (target: Element, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  return {
    frame,
    content,
    sizes,
    view,
    thing,
    states,
    attach,
    pointer,
    wheel,
    keydown,
    button,
    resize: () => resizes.forEach((r) => r()),
    glide: () => content.dataset.glide,
  };
}
/** Mutation observers report in a microtask; a timer turn is safely after it. */
const settle = () => new Promise((r) => setTimeout(r));
/** A mutation's microtask, then an animation frame, then what that frame set going. */
const nextFrame = async () => {
  await settle();
  await new Promise((r) => requestAnimationFrame(r));
  await settle();
};
const FIT = { x: 0, y: 0, scale: 0.5 };

describe("attachPanZoom", () => {
  it("fits the content at once, without a glide, and says how large it is drawn", () => {
    const s = stage();
    s.attach();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
    expect(s.states).toEqual([{ scale: 0.5, fitted: true }]);
  });
  it("says nothing when the content fits at its own size: that is where a shell starts", () => {
    const s = stage({}, { content: [400, 300] });
    s.attach();
    expect(s.view()).toEqual({ x: 0, y: 0, scale: 1 });
    expect(s.states).toEqual([]);
  });
  it("throws when the frame has no content to move", () => {
    const bare = document.body.appendChild(document.createElement("div"));
    expect(() => attachPanZoom(bare)).toThrow('attachPanZoom: the frame has no child marked data-part="content"');
  });

  it("fits again, gliding, when the frame or the content changes size, until the reader moves it", () => {
    const s = stage();
    s.attach();
    s.sizes.frame = [200, 300];
    s.resize();
    expect(s.view()).toEqual({ x: 0, y: 75, scale: 0.25 });
    expect(s.glide()).toBe("view");
    s.sizes.content = [400, 600];
    s.resize();
    expect(s.view()).toEqual({ x: 0, y: 0, scale: 0.5 });
    // the reader's view is theirs: a new size does not take it back
    s.wheel([0, 0], { deltaX: 10, deltaY: 20 });
    const theirs = s.view();
    s.sizes.frame = [400, 300];
    s.resize();
    expect(s.view()).toEqual(theirs);
    expect(s.glide()).toBeUndefined();
  });

  it("the wheel pans both ways, and the page behind does not scroll", () => {
    const s = stage();
    s.attach();
    const event = s.wheel([200, 150], { deltaX: 30, deltaY: -40 });
    expect(event.defaultPrevented).toBe(true);
    expect(s.view()).toEqual({ x: -30, y: 40, scale: 0.5 });
    expect(s.glide()).toBeUndefined();
    expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: false });
    // a mouse's wheel that counts lines
    s.wheel([200, 150], { deltaY: 3, deltaMode: 1 });
    expect(s.view()).toEqual({ x: -30, y: -8, scale: 0.5 });
  });
  it("the wheel with Ctrl or ⌘ held zooms about the pointer", () => {
    for (const held of [{ ctrlKey: true }, { metaKey: true }]) {
      const s = stage();
      s.attach();
      const before = under(s.view(), [300, 100]);
      const event = s.wheel([300, 100], { deltaY: -10, ...held });
      expect(event.defaultPrevented).toBe(true);
      expect(s.view().scale).toBeCloseTo(0.5 * Math.exp(0.1), 3);
      expect(under(s.view(), [300, 100])[0]).toBeCloseTo(before[0], 0);
      expect(under(s.view(), [300, 100])[1]).toBeCloseTo(before[1], 0);
      expect(s.states.at(-1)!.fitted).toBe(false);
      disposers.splice(0).forEach((off) => off());
      document.body.innerHTML = "";
    }
  });
  it("zooms out to half the fit and in to `maxZoom`, which is read at every gesture", () => {
    const limits = { maxZoom: 1 as number | undefined };
    const s = stage({
      get maxZoom() {
        return limits.maxZoom;
      },
    });
    s.attach();
    for (let i = 0; i < 40; i++) s.wheel([200, 150], { deltaY: -100, ctrlKey: true });
    expect(s.view().scale).toBe(1);
    limits.maxZoom = undefined;
    for (let i = 0; i < 40; i++) s.wheel([200, 150], { deltaY: -100, ctrlKey: true });
    expect(s.view().scale).toBe(6);
    for (let i = 0; i < 80; i++) s.wheel([200, 150], { deltaY: 100, ctrlKey: true });
    expect(s.view().scale).toBe(0.25);
  });

  it("a drag pans once it has gone a few pixels, and its click never reaches the content", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [50, 50], station);
    s.pointer("pointermove", 1, [52, 51], station);
    // not a drag yet
    expect(s.view()).toEqual(FIT);
    expect(s.frame.hasAttribute("data-dragging")).toBe(false);
    s.pointer("pointermove", 1, [80, 40], station);
    expect(s.view()).toEqual({ x: 30, y: -10, scale: 0.5 });
    expect(s.frame.hasAttribute("data-dragging")).toBe(true);
    expect(s.glide()).toBeUndefined();
    s.pointer("pointermove", 1, [90, 70], station);
    expect(s.view()).toEqual({ x: 40, y: 20, scale: 0.5 });
    s.pointer("pointerup", 1, [90, 70], station);
    expect(s.frame.hasAttribute("data-dragging")).toBe(false);
    const swallowed = new MouseEvent("click", { bubbles: true, cancelable: true });
    station.dispatchEvent(swallowed);
    expect(clicks).not.toHaveBeenCalled();
    expect(swallowed.defaultPrevented).toBe(true);
    // the next click is a click
    station.click();
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: false });
  });
  it("a click on the controls while a hand drags is not the drag's click: it zooms, and the drag's is still swallowed", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [50, 50], station);
    s.pointer("pointermove", 1, [80, 40], station);
    const held = s.view();
    // another pointer (a mouse beside the finger), or Enter on the focused button
    const zoom = new MouseEvent("click", { bubbles: true, cancelable: true });
    s.button("in").dispatchEvent(zoom);
    expect(zoom.defaultPrevented).toBe(false);
    expect(s.view().scale).toBeCloseTo(held.scale * PAN_ZOOM_STEP, 6);
    s.pointer("pointerup", 1, [80, 40], station);
    const swallowed = new MouseEvent("click", { bubbles: true, cancelable: true });
    station.dispatchEvent(swallowed);
    expect(clicks).not.toHaveBeenCalled();
    expect(swallowed.defaultPrevented).toBe(true);
  });
  it("a press that stays put is a click: nothing moves and the content hears it", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [50, 50], station);
    s.pointer("pointermove", 1, [52, 52], station);
    s.pointer("pointerup", 1, [52, 52], station);
    station.click();
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(s.view()).toEqual(FIT);
    expect(s.states).toEqual([{ scale: 0.5, fitted: true }]);
  });
  it("a drag that ends without a click (the pointer was cancelled) swallows no later click", async () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [50, 50]);
    s.pointer("pointermove", 1, [90, 90]);
    s.pointer("pointercancel", 1, [90, 90]);
    await settle();
    station.click();
    expect(clicks).toHaveBeenCalledTimes(1);
  });
  it("a press let go outside the frame before it was a drag is over: nothing follows the pointer back in", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [2, 150]);
    // out of the frame in one move, so the frame never saw it wander and holds no capture: the release is heard
    // on the document
    s.pointer("pointerup", 1, [-6, 150], document.body);
    s.pointer("pointermove", 1, [150, 170]);
    expect(s.view()).toEqual(FIT);
    expect(s.frame.hasAttribute("data-dragging")).toBe(false);
    expect(s.states).toEqual([{ scale: 0.5, fitted: true }]);
    // and the next click is a click
    station.click();
    expect(clicks).toHaveBeenCalledTimes(1);
  });
  it("only the main button of a mouse drags, and a press on the controls does not", () => {
    const s = stage();
    s.attach();
    s.pointer("pointerdown", 1, [50, 50], s.content, { button: 2 });
    s.pointer("pointermove", 1, [90, 90]);
    expect(s.view()).toEqual(FIT);
    s.pointer("pointerup", 1, [90, 90]);
    s.pointer("pointerdown", 2, [380, 280], s.button("in"));
    s.pointer("pointermove", 2, [300, 200], s.button("in"));
    expect(s.view()).toEqual(FIT);
  });
  it("cannot be dragged out of sight", () => {
    const s = stage();
    s.attach();
    s.pointer("pointerdown", 1, [10, 10]);
    s.pointer("pointermove", 1, [5000, 5000]);
    expect(s.view()).toEqual({ x: 368, y: 268, scale: 0.5 });
  });

  it("two fingers pinch about the point between them and carry the view; lifting one goes on from there", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [100, 150], station);
    s.pointer("pointerdown", 2, [300, 150]);
    const between = under(s.view(), [200, 150]);
    s.pointer("pointermove", 1, [50, 150], station);
    s.pointer("pointermove", 2, [350, 150]);
    expect(s.view().scale).toBeCloseTo(0.75, 3);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(between[0], 0);
    // both move right: the view goes with them
    s.pointer("pointermove", 1, [90, 150], station);
    s.pointer("pointermove", 2, [390, 150]);
    expect(under(s.view(), [240, 150])[0]).toBeCloseTo(between[0], 0);
    const pinched = s.view();
    // one finger lifts: nothing jumps, and the other drags from where it is
    s.pointer("pointerup", 2, [390, 150]);
    expect(s.view()).toEqual(pinched);
    s.pointer("pointermove", 1, [120, 170], station);
    expect(s.view().x).toBeCloseTo(pinched.x + 30, 1);
    expect(s.view().y).toBeCloseTo(pinched.y + 20, 1);
    s.pointer("pointerup", 1, [120, 170], station);
    // a pinch is not a press of what a finger started on
    station.click();
    expect(clicks).not.toHaveBeenCalled();
  });

  it("a finger left from a pinch carries the view at once, without a fresh PAN_ZOOM_DRAG to cross", () => {
    const s = stage();
    s.attach();
    s.pointer("pointerdown", 1, [100, 150]);
    s.pointer("pointerdown", 2, [300, 150]);
    s.pointer("pointermove", 2, [340, 150]);
    s.pointer("pointerup", 2, [340, 150]);
    const pinched = s.view();
    s.pointer("pointermove", 1, [102, 151]);
    expect(s.view()).toEqual({ ...pinched, x: pinched.x + 2, y: pinched.y + 1 });
    s.pointer("pointerup", 1, [102, 151]);
  });
  it("a third finger neither pinches nor makes a resting pair a pinch; the two that stay go on from where they are", () => {
    const s = stage();
    s.attach();
    const station = s.thing("build", [100, 100]);
    const clicks = vi.fn();
    station.addEventListener("click", clicks);
    s.pointer("pointerdown", 1, [100, 150], station);
    s.pointer("pointerdown", 2, [300, 150]);
    s.pointer("pointerdown", 3, [200, 250]);
    s.pointer("pointermove", 3, [260, 290]);
    s.pointer("pointermove", 2, [301, 150]);
    expect(s.view()).toEqual(FIT);
    // the first lifts: the second and third grip from where they are, and jitter is still not a pinch
    s.pointer("pointerup", 1, [100, 150], station);
    s.pointer("pointermove", 3, [261, 291]);
    expect(s.view()).toEqual(FIT);
    s.pointer("pointerup", 2, [301, 150]);
    s.pointer("pointerup", 3, [261, 291]);
    station.click();
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(s.states.at(-1)?.fitted ?? true).toBe(true);
  });
  it("what the wheel or a key does while a hand holds the content is kept when the hand moves it", () => {
    for (const how of ["wheel", "zoom", "key", "fit"] as const) {
      for (const fingers of [1, 2]) {
        const s = stage();
        s.attach();
        if (how === "fit") s.button("in").click();
        s.pointer("pointerdown", 1, [100, 150]);
        if (fingers === 2) s.pointer("pointerdown", 2, [300, 150]);
        if (how === "wheel") s.wheel([200, 150], { deltaX: 0, deltaY: -40 });
        else if (how === "zoom") s.wheel([200, 150], { deltaY: -20, ctrlKey: true });
        else if (how === "key") s.keydown(s.button("in"), "ArrowLeft");
        else s.button("fit").click();
        const between = s.view();
        // carried 10 px right
        s.pointer("pointermove", 1, [110, 150]);
        if (fingers === 2) s.pointer("pointermove", 2, [310, 150]);
        expect([how, fingers, s.view()]).toEqual([how, fingers, { ...between, x: between.x + 10 }]);
        disposers.splice(0).forEach((off) => off());
        document.body.innerHTML = "";
      }
    }
  });

  it("the buttons zoom about the middle of the frame, with a short glide, and Fit hands the view back", () => {
    const s = stage();
    s.attach();
    const middle = under(s.view(), [200, 150]);
    s.button("in").click();
    expect(s.view().scale).toBeCloseTo(0.5 * PAN_ZOOM_STEP, 3);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(middle[0], 0);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(middle[1], 0);
    expect(s.glide()).toBe("step");
    expect(s.states.at(-1)!.fitted).toBe(false);
    s.button("out").click();
    s.button("out").click();
    expect(s.view().scale).toBeCloseTo(0.5 / PAN_ZOOM_STEP, 3);
    s.button("fit").click();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBe("view");
    expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: true });
  });
  it("Fit does nothing while the frame has the view, and a `data-zoom` in the content is the content's own", () => {
    const s = stage();
    s.attach();
    s.button("fit").click();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
    expect(s.states).toEqual([{ scale: 0.5, fitted: true }]);
    const stray = s.content.appendChild(document.createElement("button"));
    stray.setAttribute("data-zoom", "in");
    stray.click();
    expect(s.view()).toEqual(FIT);
  });

  it("on the controls, the arrow keys pan, + and − zoom and 0 fits; elsewhere the keys are the content's", () => {
    const s = stage();
    s.attach();
    const pressed = s.keydown(s.button("fit"), "ArrowRight");
    expect(pressed.defaultPrevented).toBe(true);
    expect(s.view()).toEqual({ x: -PAN_ZOOM_NUDGE, y: 0, scale: 0.5 });
    expect(s.glide()).toBe("step");
    s.keydown(s.button("fit"), "ArrowDown");
    s.keydown(s.button("fit"), "ArrowLeft");
    s.keydown(s.button("fit"), "ArrowUp");
    expect(s.view()).toEqual(FIT);
    s.keydown(s.button("out"), "+");
    expect(s.view().scale).toBeCloseTo(0.5 * PAN_ZOOM_STEP, 3);
    s.keydown(s.button("out"), "-");
    expect(s.view().scale).toBeCloseTo(0.5, 3);
    expect(s.states.at(-1)!.fitted).toBe(false);
    s.keydown(s.button("out"), "0");
    expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: true });
    // a key the frame has no use for is left alone, and so is a shortcut
    expect(s.keydown(s.button("out"), "a").defaultPrevented).toBe(false);
    expect(s.keydown(s.button("out"), "ArrowLeft", { metaKey: true }).defaultPrevented).toBe(false);
    // in the content, the arrows belong to what is there (a scene's own roving)
    const station = s.thing("build", [100, 100]);
    expect(s.keydown(station, "ArrowRight").defaultPrevented).toBe(false);
    expect(s.view()).toEqual(FIT);
  });

  it("brings what a key moved focus to into the frame, and leaves focus that moved by itself alone", async () => {
    const s = stage();
    s.attach();
    for (let i = 0; i < 4; i++) s.button("in").click();
    const zoomed = s.view();
    const far = s.thing("ship", [700, 500]);
    // the browser scrolled the clipped frame to it: that is undone, the view moves instead
    s.frame.scrollLeft = 40;
    far.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(s.frame.scrollLeft).toBe(0);
    expect(s.view()).toEqual(zoomed);
    s.keydown(far, "Tab");
    far.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    const r = far.getBoundingClientRect();
    expect(r.right).toBeLessThanOrEqual(100 + 400 - 8 + 0.01);
    expect(r.bottom).toBeLessThanOrEqual(50 + 300 - 8 + 0.01);
    expect(r.left).toBeGreaterThanOrEqual(100 + 8 - 0.01);
    expect(s.glide()).toBe("step");
    // what is in the frame already stays where it is
    const shown = s.view();
    s.keydown(far, "Tab");
    far.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(s.view()).toEqual(shown);
    // the key is forgotten by the next turn
    await settle();
    s.button("fit").click();
    for (let i = 0; i < 4; i++) s.button("in").click();
    far.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(s.view()).toEqual(zoomed);
  });

  it("moves in on the spotlit thing while the view is the frame's, gliding there and back", async () => {
    const s = stage();
    s.thing("ship", [600, 400], [40, 40]);
    s.attach();
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    // the middle of the thing, (620, 420), in the middle of the frame, at twice and a half the fit
    expect(s.view().scale).toBe(1.25);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
    expect(s.glide()).toBe("view");
    // still the frame's view: Fit has nothing to give back
    expect(s.states.at(-1)).toEqual({ scale: 1.25, fitted: true });
    s.frame.removeAttribute("data-spotlight");
    await settle();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBe("view");
  });
  it("measures the spotlit thing through a glide that is under way, and takes in everything that carries the id", async () => {
    const s = stage();
    s.thing("ship", [600, 400], [40, 40]);
    // its label, drawn apart from it
    s.thing("ship", [600, 300], [80, 20], "span");
    s.thing("test", [100, 100], [40, 40]);
    s.frame.setAttribute("data-spotlight", "test");
    s.attach();
    // attached with a spotlight: shown at once
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
    expect(s.glide()).toBeUndefined();
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    // the box round both, (600, 300) to (680, 440)
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(640, 1);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(370, 1);
  });
  it("frames all of a large spotlit thing, less near than 2.5 times the fit; one too large keeps its button in sight", async () => {
    const s = stage();
    // a group round a long belt: its body 400 × 100 at (200, 250) and its label's button over its left end
    s.thing("line", [200, 250], [400, 100], "div");
    s.thing("line", [210, 200], [80, 30], "span").setAttribute("role", "button");
    s.attach();
    s.frame.setAttribute("data-spotlight", "line");
    await settle();
    // the box round both, (200, 200) to (600, 350): 400 wide, at most (400 - 16) / 400 on screen, not 1.25
    expect(s.view().scale).toBeCloseTo(0.96, 10);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(400, 1);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(275, 1);
    expect(under(s.view(), [8, 0])[0]).toBeCloseTo(200, 1);
    // it grows a little (6px to the right): it is drawn no more than a few pixels from where it was, and the view stays
    const still = s.content.style.transform;
    const grown = s.thing("line", [560, 200], [46, 30], "span");
    await nextFrame();
    expect(s.content.style.transform).toBe(still);
    // by more (100px), and the view frames it again
    grown.remove();
    s.thing("line", [560, 200], [140, 30], "span");
    await nextFrame();
    expect(s.view().scale).toBeCloseTo(384 / 500, 10);

    // reaching out of the content (1600 wide, at the fit 800 on screen): centred at the fit, its button would stand
    // left of the frame, at -190; it is brought in, 8px from the edge
    const t = stage();
    t.thing("wide", [-400, 250], [1600, 100], "div");
    const press = t.thing("wide", [-380, 200], [80, 30], "span");
    press.setAttribute("role", "button");
    t.attach();
    t.frame.setAttribute("data-spotlight", "wide");
    await settle();
    expect(t.view().scale).toBe(0.5);
    const r = press.getBoundingClientRect();
    expect(r.left - 100).toBeCloseTo(8, 1);
    expect(r.top - 50).toBeGreaterThanOrEqual(8);
    expect(r.bottom - 50).toBeLessThanOrEqual(292);
  });
  it("measures a spotlit SVG group by the shapes it holds, not by the box the browser gives the group", async () => {
    // Firefox gives a group that holds a looping transform (an arm's swing, a critter at work) a box far larger than
    // what it draws, and larger or smaller as the loop turns: the view moved and zoomed each time the content changed
    const s = stage();
    const NS = "http://www.w3.org/2000/svg";
    const svg = s.content.appendChild(document.createElementNS(NS, "svg"));
    const place = (el: Element, at: () => PanZoomPoint, size: () => PanZoomPoint) => {
      el.getBoundingClientRect = () => {
        const v = s.view();
        const [[x, y], [w, h]] = [at(), size()];
        return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, w * v.scale, h * v.scale);
      };
    };
    const arm = svg.appendChild(document.createElementNS(NS, "g"));
    arm.setAttribute("data-select", "arm");
    let swing = 300;
    place(
      arm,
      () => [100, 100],
      () => [swing, swing],
    );
    const link = arm.appendChild(document.createElementNS(NS, "g"));
    place(
      link,
      () => [100, 100],
      () => [swing, swing],
    );
    place(
      link.appendChild(document.createElementNS(NS, "rect")),
      () => [200, 200],
      () => [40, 30],
    );
    place(
      link.appendChild(document.createElementNS(NS, "line")),
      () => [210, 230],
      () => [20, 0],
    );
    // a shape not drawn (hidden) is nowhere
    place(
      arm.appendChild(document.createElementNS(NS, "circle")),
      () => [0, 0],
      () => [0, 0],
    );
    s.attach();
    s.frame.setAttribute("data-spotlight", "arm");
    await settle();
    // what it draws, (200, 200) to (240, 230): small, so 2.5 times the fit, about its middle
    expect(s.view().scale).toBeCloseTo(1.25, 10);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(220, 1);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(215, 1);
    // the group's own box swings as the loop turns: the view stands still
    const still = s.content.style.transform;
    swing = 120;
    s.content.appendChild(document.createElement("i"));
    await nextFrame();
    expect(s.content.style.transform).toBe(still);
  });
  it("a spotlight never takes the reader's view; Fit goes to it, and something not there is no spotlight", async () => {
    const s = stage();
    s.thing("ship", [600, 400], [40, 40]);
    s.attach();
    s.wheel([0, 0], { deltaX: 25, deltaY: 0 });
    const theirs = s.view();
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    expect(s.view()).toEqual(theirs);
    s.button("fit").click();
    expect(s.view().scale).toBe(1.25);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    s.frame.setAttribute("data-spotlight", "gone");
    await settle();
    expect(s.view()).toEqual(FIT);
    // something that is not drawn is nowhere
    const hidden = s.thing("hidden", [0, 0], [0, 0]);
    expect(hidden.getBoundingClientRect().width).toBe(0);
    s.frame.setAttribute("data-spotlight", "hidden");
    await settle();
    expect(s.view()).toEqual(FIT);
  });
  it("finds the spotlight again when the content changes size", async () => {
    const s = stage();
    s.thing("ship", [600, 400], [40, 40]);
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    s.sizes.frame = [200, 300];
    s.resize();
    expect(s.view().scale).toBe(0.625);
    expect(under(s.view(), [100, 150])[0]).toBeCloseTo(620, 1);
  });

  it("a hidden frame keeps its view, and is drawn fitted from the first frame it shows, without a glide", () => {
    const s = stage();
    // in a closed Collapsible: nothing has a size
    s.sizes.frame = [0, 0];
    s.sizes.content = [0, 0];
    s.attach();
    expect(s.content.style.transform).toBe("");
    const open = (frame: [number, number] = [400, 300]) => {
      s.sizes.frame = frame;
      s.sizes.content = [800, 600];
      s.resize();
    };
    const close = () => {
      s.sizes.frame = [0, 0];
      s.sizes.content = [0, 0];
      s.resize();
    };
    open();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
    // the reader's view, through a close and an open
    s.button("in").click();
    const theirs = s.view();
    close();
    expect(s.view()).toEqual(theirs);
    open();
    expect(s.view()).toEqual(theirs);
    expect(s.glide()).toBeUndefined();
    // given back, closed, and opened at another size: fitted to that at once
    s.button("fit").click();
    close();
    expect(s.view()).toEqual(FIT);
    open([200, 300]);
    expect(s.view()).toEqual({ x: 0, y: 75, scale: 0.25 });
    expect(s.glide()).toBeUndefined();
    // never told it was drawn at its own size
    expect(s.states.some((state) => state.scale === 1)).toBe(false);
  });

  it("in a closed <details>, which keeps its size, it is hidden all the same: nothing glides, and it is drawn as it is once opened", async () => {
    const s = stage();
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(fn: typeof seen) {
          seen = fn;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const details = document.body.appendChild(document.createElement("details"));
    details.open = true;
    details.append(s.frame);
    // content-visibility: hidden keeps the frame's layout size, and the browser says it is not drawn
    let drawn = true;
    s.frame.checkVisibility = () => drawn;
    s.thing("ship", [600, 400]);
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    const toggle = async (open: boolean) => {
      drawn = open;
      details.open = open;
      await settle();
    };
    await toggle(false);
    // the spotlight taken away while closed: no glide is set going on what is not drawn, and the view is kept
    const kept = s.content.style.transform;
    s.frame.removeAttribute("data-spotlight");
    await nextFrame();
    expect(s.content.style.transform).toBe(kept);
    expect(s.glide()).toBeUndefined();
    // opened: fitted at once, before the frame is painted, without a glide
    await toggle(true);
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
    // spotlit again while closed, and opened: on it at once
    await toggle(false);
    s.frame.setAttribute("data-spotlight", "ship");
    await nextFrame();
    expect(s.view()).toEqual(FIT);
    await toggle(true);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    expect(s.glide()).toBeUndefined();
    // hidden and shown again with nothing to say so but the IntersectionObserver (content-visibility set by the app)
    seen!([{ isIntersecting: false }]);
    drawn = false;
    s.frame.removeAttribute("data-spotlight");
    await nextFrame();
    expect(s.glide()).toBeUndefined();
    drawn = true;
    seen!([{ isIntersecting: true }]);
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
  });

  it("in a <dialog>, which has no size while closed, is measured once it has one, not as it opens", async () => {
    const s = stage();
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.setAttribute("open", "");
    dialog.append(s.frame);
    // where the thing is drawn: where its loop starts as the dialog opens, and on the page's clock once the scene in it
    // is told it has a size (attachMotion, by a ResizeObserver)
    let at: PanZoomPoint = [600, 400];
    const ship = s.thing("ship", [0, 0]);
    ship.getBoundingClientRect = () => {
      const v = s.view();
      return box(100 + v.x + at[0] * v.scale, 50 + v.y + at[1] * v.scale, 40 * v.scale, 40 * v.scale);
    };
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    dialog.removeAttribute("open");
    s.sizes.frame = [0, 0];
    s.resize();
    await settle();
    // opened: it is not measured yet, with the thing where its loop starts
    at = [100, 100];
    dialog.setAttribute("open", "");
    s.sizes.frame = [400, 300];
    await settle();
    at = [600, 400];
    s.resize();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    expect(s.glide()).toBeUndefined();
  });

  it('in a hidden="until-found" box, which keeps its size, is drawn as it is the moment the box is shown', async () => {
    const s = stage();
    const outer = document.body.appendChild(document.createElement("div"));
    outer.append(s.frame);
    let drawn = true;
    s.frame.checkVisibility = () => drawn;
    s.thing("ship", [600, 400]);
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    drawn = false;
    outer.setAttribute("hidden", "until-found");
    s.frame.removeAttribute("data-spotlight");
    await settle();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    // shown (found by the page's search, or by the app): before the frame is painted, with nothing else to tell
    drawn = true;
    outer.removeAttribute("hidden");
    await settle();
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBeUndefined();
  });

  it("opened from a closed <details>, is looked at again as the next frame starts, and drawn where the thing is then", async () => {
    const s = stage();
    const details = document.body.appendChild(document.createElement("details"));
    details.open = true;
    details.append(s.frame);
    let drawn = true;
    s.frame.checkVisibility = () => drawn;
    // Firefox, opened by a click between frames: what was hidden is drawn where it stood until that frame starts
    let at: PanZoomPoint = [600, 400];
    const ship = s.thing("ship", [0, 0]);
    ship.getBoundingClientRect = () => {
      const v = s.view();
      return box(100 + v.x + at[0] * v.scale, 50 + v.y + at[1] * v.scale, 40 * v.scale, 40 * v.scale);
    };
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    drawn = false;
    details.open = false;
    await settle();
    at = [100, 100];
    drawn = true;
    details.open = true;
    await settle();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
    // the frame starts: the thing is where it is now, and the frame is drawn on it, without a glide
    at = [600, 400];
    await new Promise((r) => requestAnimationFrame(r));
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    expect(s.glide()).toBeUndefined();
  });

  describe("a hand that takes the content while it glides takes it where it is drawn", () => {
    /** Zoomed in twice, then Fit pressed: gliding back to the fit, drawn at `drawn` this moment. */
    const gliding = (drawn = "matrix(0.669, 0, 0, 0.669, -115, -57)") => {
      const s = stage();
      s.attach();
      s.button("in").click();
      s.button("in").click();
      s.button("fit").click();
      expect(s.glide()).toBe("view");
      const real = window.getComputedStyle.bind(window);
      vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
        el === s.content ? ({ transform: drawn } as CSSStyleDeclaration) : real(el, pseudo),
      );
      return s;
    };
    afterEach(() => vi.restoreAllMocks());
    it("a drag", () => {
      const s = gliding();
      s.pointer("pointerdown", 1, [50, 50]);
      s.pointer("pointermove", 1, [56, 50]);
      expect(s.view()).toEqual({ x: -109, y: -57, scale: 0.669 });
      expect(s.glide()).toBeUndefined();
      s.pointer("pointerup", 1, [56, 50]);
      expect(s.view()).toEqual({ x: -109, y: -57, scale: 0.669 });
    });
    it("the wheel, and the wheel that zooms", () => {
      const s = gliding();
      s.wheel([200, 150], { deltaY: 2 });
      expect(s.view()).toEqual({ x: -115, y: -59, scale: 0.669 });
      const t = gliding();
      t.wheel([0, 0], { deltaY: -10, ctrlKey: true });
      expect(t.view().scale).toBeCloseTo(0.669 * Math.exp(0.1), 3);
      expect(under(t.view(), [0, 0])[0]).toBeCloseTo(115 / 0.669, 0);
    });
    it("a press that is only a click lets the glide go on", () => {
      const s = gliding();
      s.pointer("pointerdown", 1, [50, 50]);
      // held where it is drawn meanwhile
      expect(s.view()).toEqual({ x: -115, y: -57, scale: 0.669 });
      s.pointer("pointerup", 1, [50, 50]);
      expect(s.view()).toEqual(FIT);
      expect(s.glide()).toBe("view");
      expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: true });
    });
    it("a press that is only a click lets a button's or a key's glide go on, from where it held it", () => {
      for (const start of ["in", "ArrowLeft"]) {
        const s = stage();
        s.attach();
        if (start === "in") s.button("in").click();
        else s.keydown(s.button("in"), start);
        const going = s.view();
        expect(s.glide()).toBe("step");
        // a fifth of the way there
        const at = { x: going.x / 5, y: going.y / 5, scale: 0.5 + (going.scale - 0.5) / 5 };
        const real = window.getComputedStyle.bind(window);
        const spy = vi
          .spyOn(window, "getComputedStyle")
          .mockImplementation((el, pseudo) =>
            el === s.content
              ? ({ transform: `matrix(${at.scale}, 0, 0, ${at.scale}, ${at.x}, ${at.y})` } as CSSStyleDeclaration)
              : real(el, pseudo),
          );
        s.pointer("pointerdown", 1, [50, 50]);
        expect(s.view()).toEqual(at);
        s.pointer("pointerup", 1, [50, 50]);
        // on its way again, not drawn at its end at once
        expect(s.view()).toEqual(going);
        expect(s.glide()).toBe("step");
        expect(s.states.at(-1)!.fitted).toBe(false);
        spy.mockRestore();
      }
    });
    it("two fingers that rest and lift without moving are a click too", () => {
      const s = gliding();
      s.pointer("pointerdown", 1, [50, 50]);
      s.pointer("pointerdown", 2, [150, 50]);
      expect(s.view()).toEqual({ x: -115, y: -57, scale: 0.669 });
      s.pointer("pointerup", 1, [50, 50]);
      s.pointer("pointerup", 2, [150, 50]);
      expect(s.view()).toEqual(FIT);
      expect(s.glide()).toBe("view");
      expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: true });
    });
    it("two fingers that rest and jitter by less than PAN_ZOOM_DRAG, as a real screen's do, are a click too", () => {
      const jitters: [PanZoomPoint, PanZoomPoint][] = [
        [
          [51, 50],
          [150, 50],
        ],
        [
          [50.3, 50],
          [150, 50],
        ],
        // 3 px on the diagonal: about 2.1 each way
        [
          [50 + 3 / Math.SQRT2, 50 + 3 / Math.SQRT2],
          [150, 50],
        ],
        // both move a little the same way, and the spread too
        [
          [52, 51],
          [151.5, 52],
        ],
      ];
      for (const [a, b] of jitters) {
        const s = gliding();
        s.pointer("pointerdown", 1, [50, 50]);
        s.pointer("pointerdown", 2, [150, 50]);
        s.pointer("pointermove", 1, a);
        s.pointer("pointermove", 2, b);
        expect(s.view()).toEqual({ x: -115, y: -57, scale: 0.669 });
        s.pointer("pointerup", 1, a);
        s.pointer("pointerup", 2, b);
        expect(s.view()).toEqual(FIT);
        expect(s.glide()).toBe("view");
        expect(s.states.at(-1)).toEqual({ scale: 0.5, fitted: true });
        expect(s.button("fit").getAttribute("aria-disabled")).toBe("true");
        vi.restoreAllMocks();
      }
    });
    it("two fingers that spread, or carry their midpoint, by PAN_ZOOM_DRAG pinch from where they pressed", () => {
      const pinches: { a: PanZoomPoint; b: PanZoomPoint; scale: number; x: number; y: number }[] = [
        // spread by 4: from 100 apart to 104, about the point between them
        { a: [48, 50], b: [152, 50], scale: 0.669 * 1.04, x: -115 - (100 + 115) * 0.04, y: -57 - (50 + 57) * 0.04 },
        // both carried 4 px right, the spread unchanged
        { a: [54, 50], b: [154, 50], scale: 0.669, x: -111, y: -57 },
      ];
      for (const { a, b, scale, x, y } of pinches) {
        const s = gliding();
        const station = s.thing("build", [100, 100]);
        const clicks = vi.fn();
        station.addEventListener("click", clicks);
        s.pointer("pointerdown", 1, [50, 50], station);
        s.pointer("pointerdown", 2, [150, 50]);
        s.pointer("pointermove", 1, a, station);
        s.pointer("pointermove", 2, b);
        // measured from where they pressed: not 4 px late
        expect(s.view().scale).toBeCloseTo(scale, 4);
        expect(s.view().x).toBeCloseTo(x, 3);
        expect(s.view().y).toBeCloseTo(y, 3);
        expect(s.glide()).toBeUndefined();
        // once a pinch, it follows every move after, however small
        const pinched = s.view();
        s.pointer("pointermove", 2, [b[0] + 0.5, b[1]]);
        expect(s.view()).not.toEqual(pinched);
        s.pointer("pointerup", 1, a, station);
        s.pointer("pointerup", 2, b);
        expect(s.states.at(-1)!.fitted).toBe(false);
        expect(s.button("fit").getAttribute("aria-disabled")).toBeNull();
        station.click();
        expect(clicks).not.toHaveBeenCalled();
        vi.restoreAllMocks();
      }
    });
    it("a glide that Fit, a button or a key sets off under a hand that holds it stops where it is drawn as the hand moves", () => {
      // Fit and + pressed by another pointer (a mouse beside a finger), or by a key: none of them is the drag's click
      for (const how of ["fit", "in", "0", "ArrowLeft"] as const) {
        for (const fingers of [1, 2]) {
          const s = stage();
          s.attach();
          if (how === "fit" || how === "0") s.button("in").click();
          s.pointer("pointerdown", 1, [100, 150]);
          if (fingers === 2) s.pointer("pointerdown", 2, [300, 150]);
          // a drag of 10 px to the right: the hand holds the content
          s.pointer("pointermove", 1, [110, 150]);
          if (fingers === 2) s.pointer("pointermove", 2, [310, 150]);
          const held = s.view();
          if (how === "fit" || how === "in") s.button(how).click();
          else s.keydown(s.button("in"), how);
          expect([how, fingers, s.glide()]).toEqual([how, fingers, how === "fit" || how === "0" ? "view" : "step"]);
          const going = s.view();
          // a third of the way there this moment
          const k = 1 / 3;
          const at = {
            x: held.x + (going.x - held.x) * k,
            y: held.y + (going.y - held.y) * k,
            scale: held.scale + (going.scale - held.scale) * k,
          };
          const real = window.getComputedStyle.bind(window);
          vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
            el === s.content
              ? ({ transform: `matrix(${at.scale}, 0, 0, ${at.scale}, ${at.x}, ${at.y})` } as CSSStyleDeclaration)
              : real(el, pseudo),
          );
          // carried 2 px more: from where it is drawn, not from where the glide was going
          s.pointer("pointermove", 1, [112, 150]);
          if (fingers === 2) s.pointer("pointermove", 2, [312, 150]);
          const v = s.view();
          expect([how, fingers, v.x]).toEqual([how, fingers, expect.closeTo(at.x + 2, 1)]);
          expect([how, fingers, v.y]).toEqual([how, fingers, expect.closeTo(at.y, 1)]);
          expect([how, fingers, v.scale]).toEqual([how, fingers, expect.closeTo(at.scale, 3)]);
          expect(s.glide()).toBeUndefined();
          s.pointer("pointerup", 1, [112, 150]);
          if (fingers === 2) s.pointer("pointerup", 2, [312, 150]);
          expect(s.view()).toEqual(v);
          vi.restoreAllMocks();
          disposers.splice(0).forEach((off) => off());
          document.body.innerHTML = "";
        }
      }
    });
    it("but once the glide is over, the view is where it went", () => {
      const s = gliding("matrix(0.5, 0, 0, 0.5, 0, 0)");
      s.pointer("pointerdown", 1, [50, 50]);
      s.pointer("pointermove", 1, [56, 50]);
      expect(s.view()).toEqual({ x: 6, y: 0, scale: 0.5 });
    });
  });

  it("brings what a key moved focus to out from under the controls", () => {
    const s = stage();
    s.attach();
    // the plate in the frame's bottom right corner, 8 px in: 142 × 38
    const controls = s.frame.querySelector<HTMLElement>("[data-part=controls]")!;
    controls.getBoundingClientRect = () => box(100 + 400 - 8 - 142, 50 + 300 - 8 - 38, 142, 38);
    for (let i = 0; i < 4; i++) s.button("in").click();
    const far = s.thing("ship", [700, 500]);
    s.keydown(far, "Tab");
    far.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    const r = far.getBoundingClientRect();
    const c = controls.getBoundingClientRect();
    const overlap =
      Math.max(0, Math.min(r.right, c.right) - Math.max(r.left, c.left)) > 0 &&
      Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top)) > 0;
    expect(overlap).toBe(false);
    expect(r.bottom).toBeLessThanOrEqual(c.top - 8 + 0.01);
    expect(r.top).toBeGreaterThanOrEqual(50 + 8 - 0.01);
    expect(r.right).toBeLessThanOrEqual(100 + 400 - 8 + 0.01);
  });

  describe("stays with the spotlit thing", () => {
    it("finds it when it comes into the content", async () => {
      const s = stage();
      s.attach();
      s.frame.setAttribute("data-spotlight", "late");
      await settle();
      expect(s.view()).toEqual(FIT);
      s.thing("late", [600, 400]);
      await nextFrame();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
      expect(s.glide()).toBe("view");
    });
    it("follows it when it moves, while the view is not the reader's", async () => {
      const s = stage();
      const ship = s.thing("ship", [600, 400]);
      s.frame.setAttribute("data-spotlight", "ship");
      s.attach();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      const moveTo = ([x, y]: PanZoomPoint) => {
        ship.getBoundingClientRect = () => {
          const v = s.view();
          return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, 40 * v.scale, 40 * v.scale);
        };
        // as a renderer moves it: an attribute changes
        ship.setAttribute("transform", `translate(${x} ${y})`);
      };
      moveTo([100, 200]);
      await nextFrame();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(220, 1);
      // a little (its label's text grew): the view stays still
      const still = s.content.style.transform;
      moveTo([108, 204]);
      await nextFrame();
      expect(s.content.style.transform).toBe(still);
      // something else changing does not move the view, nor start its glide again
      const before = s.content.style.transform;
      s.content.appendChild(document.createElement("span")).setAttribute("data-select", "other");
      await nextFrame();
      expect(s.content.style.transform).toBe(before);
      // the reader's view is theirs
      s.wheel([0, 0], { deltaX: 25, deltaY: 0 });
      const theirs = s.view();
      moveTo([300, 300]);
      await nextFrame();
      expect(s.view()).toEqual(theirs);
    });

    /** A glide under way on the spotlit thing, from `from` to `to` (content pixels), as `attachMotion` makes one. */
    const gliding = (s: ReturnType<typeof stage>, from: PanZoomPoint, to: PanZoomPoint, aside = true) => {
      class Effect {
        target: Element | null = null;
        getComputedTiming() {
          return { endTime: 700 };
        }
      }
      vi.stubGlobal("KeyframeEffect", Effect);
      const el = s.thing("crate", from);
      const effect = new Effect();
      effect.target = el;
      let end!: () => void;
      const glide = { effect, playState: "running", finished: new Promise<void>((r) => (end = r)) };
      let done = false;
      el.getAnimations = () => (done ? [] : [glide as unknown as Animation]);
      el.getBoundingClientRect = () => {
        const v = s.view();
        // set aside, it stands where it is going (if the effect can be set aside at all)
        const [x, y] = done || (aside && effect.target === null) ? to : from;
        return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, 40 * v.scale, 40 * v.scale);
      };
      return () => {
        done = true;
        glide.playState = "finished";
        end();
      };
    };
    it("aims at where a gliding thing is going", async () => {
      const s = stage();
      s.attach();
      gliding(s, [100, 100], [600, 400]);
      s.frame.setAttribute("data-spotlight", "crate");
      await settle();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
    });
    it("finds it again when its glide ends", async () => {
      const s = stage();
      s.attach();
      const end = gliding(s, [100, 100], [600, 400], false);
      s.frame.setAttribute("data-spotlight", "crate");
      await settle();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
      end();
      await nextFrame();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
      expect(s.glide()).toBe("view");
    });
  });

  it("leaves the page's own CSS transitions and animations in place, and finds the thing again when they end", async () => {
    // WebKit does not put a CSSTransition or a CSSAnimation back as it was once its effect has been set aside
    for (const kind of ["CSSTransition", "CSSAnimation"]) {
      const s = stage();
      s.attach();
      class Effect {
        writes = 0;
        #target: Element | null = null;
        get target() {
          return this.#target;
        }
        set target(el: Element | null) {
          this.writes++;
          this.#target = el;
        }
        getComputedTiming() {
          return { endTime: 1500 };
        }
      }
      class Css {}
      vi.stubGlobal("KeyframeEffect", Effect);
      vi.stubGlobal(kind, Css);
      const el = s.thing("x", [100, 100]);
      const effect = new Effect();
      effect.target = el;
      effect.writes = 0;
      let end!: () => void;
      let done = false;
      const glide = Object.assign(new Css(), {
        effect,
        playState: "running",
        finished: new Promise<void>((r) => (end = r)),
      });
      el.getAnimations = () => (done ? [] : [glide as unknown as Animation]);
      el.getBoundingClientRect = () => {
        const v = s.view();
        const [x, y] = done ? [600, 400] : [100, 100];
        return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, 40 * v.scale, 40 * v.scale);
      };
      s.frame.setAttribute("data-spotlight", "x");
      await nextFrame();
      expect(effect.writes).toBe(0);
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
      done = true;
      end();
      await nextFrame();
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
      vi.unstubAllGlobals();
    }
  });

  it("gives the content the scale it is drawn at, for lines that keep their width on screen", async () => {
    const s = stage();
    s.attach();
    expect(s.content.style.getPropertyValue("--pan-zoom-scale")).toBe("0.5");
    await new Promise((r) => setTimeout(r, 150));
    s.button("in").click();
    expect(s.content.style.getPropertyValue("--pan-zoom-scale")).toBe(String(+(0.5 * PAN_ZOOM_STEP).toFixed(4)));
  });

  it("writes the scale a step behind a hand that zooms, and lands on the one it leaves", async () => {
    // each write restyles all of the content: a wheel that zooms every frame does not write every frame
    const s = stage();
    s.attach();
    await new Promise((r) => setTimeout(r, 150));
    const writes: string[] = [];
    const set = s.content.style.setProperty.bind(s.content.style);
    s.content.style.setProperty = (name: string, value: string | null, priority?: string) => {
      if (name === "--pan-zoom-scale") writes.push(String(value));
      set(name, value, priority);
    };
    for (let i = 0; i < 20; i++) s.wheel([200, 150], { deltaY: -4, ctrlKey: true });
    expect(writes.length).toBe(1);
    await new Promise((r) => setTimeout(r, 150));
    expect(writes.length).toBe(2);
    expect(s.content.style.getPropertyValue("--pan-zoom-scale")).toBe(String(+s.view().scale.toFixed(4)));
    // and nothing more once it is there
    await new Promise((r) => setTimeout(r, 150));
    expect(writes.length).toBe(2);
  });

  it("does not move the content from under a hand that holds it; a click lets it go on", async () => {
    const s = stage();
    const ship = s.thing("ship", [600, 400]);
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    const lit = s.view();
    const moveTo = ([x, y]: PanZoomPoint) => {
      ship.getBoundingClientRect = () => {
        const v = s.view();
        return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, 40 * v.scale, 40 * v.scale);
      };
      ship.setAttribute("transform", `translate(${x} ${y})`);
    };
    // held, and the spotlit thing moves: the content stays under the hand
    s.pointer("pointerdown", 1, [50, 50]);
    moveTo([100, 200]);
    await nextFrame();
    expect(s.view()).toEqual(lit);
    // the hand lets go without dragging: now the view goes after it
    s.pointer("pointerup", 1, [50, 50]);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
    expect(s.glide()).toBe("view");
    const after = s.view();
    // held again while it moves, then dragged: the drag starts from where it was held
    s.pointer("pointerdown", 1, [50, 50]);
    moveTo([600, 400]);
    await nextFrame();
    s.pointer("pointermove", 1, [56, 50]);
    expect(s.view()).toEqual({ ...after, x: after.x + 6 });
    s.pointer("pointerup", 1, [56, 50]);
    expect(s.view()).toEqual({ ...after, x: after.x + 6 });
  });

  it("two fingers that rest without moving while the spotlight changes let the view go to it when they lift", async () => {
    const s = stage();
    s.thing("ship", [600, 400]);
    s.attach();
    s.pointer("pointerdown", 1, [50, 50]);
    s.pointer("pointerdown", 2, [150, 50]);
    s.frame.setAttribute("data-spotlight", "ship");
    await nextFrame();
    expect(s.view()).toEqual(FIT);
    s.pointer("pointerup", 2, [150, 50]);
    s.pointer("pointerup", 1, [50, 50]);
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
    expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
    expect(s.glide()).toBe("view");
    expect(s.states.at(-1)!.fitted).toBe(true);
  });
  it("and so do two that jitter by less than PAN_ZOOM_DRAG", async () => {
    for (const jitter of [1, 0.3]) {
      const s = stage();
      s.thing("ship", [600, 400]);
      s.attach();
      s.pointer("pointerdown", 1, [50, 50]);
      s.pointer("pointerdown", 2, [150, 50]);
      s.frame.setAttribute("data-spotlight", "ship");
      await nextFrame();
      s.pointer("pointermove", 2, [150 + jitter, 50]);
      s.pointer("pointermove", 1, [50, 50 - jitter]);
      expect(s.view()).toEqual(FIT);
      s.pointer("pointerup", 2, [150 + jitter, 50]);
      s.pointer("pointerup", 1, [50, 50 - jitter]);
      expect(under(s.view(), [200, 150])[0]).toBeCloseTo(620, 1);
      expect(under(s.view(), [200, 150])[1]).toBeCloseTo(420, 1);
      expect(s.glide()).toBe("view");
      expect(s.states.at(-1)!.fitted).toBe(true);
      disposers.splice(0).forEach((off) => off());
      document.body.innerHTML = "";
    }
  });

  it("keeps the reader's view in the frame when the content shrinks under it", () => {
    const s = stage();
    s.attach();
    for (let i = 0; i < 3; i++) s.button("in").click();
    // dragged as far as it goes toward the far end: a strip of the content is left in the frame
    s.pointer("pointerdown", 1, [10, 10]);
    s.pointer("pointermove", 1, [-5000, -5000]);
    s.pointer("pointerup", 1, [-5000, -5000]);
    const theirs = s.view();
    expect(theirs.x).toBeCloseTo(32 - 800 * theirs.scale, 1);
    // the content loses most of its width and height (a line of seven becomes three)
    s.sizes.content = [240, 180];
    s.resize();
    const v = s.view();
    const kept = keepInFrame(theirs, [400, 300], [240, 180]);
    expect(v.x).toBeCloseTo(kept.x, 1);
    expect(v.y).toBeCloseTo(kept.y, 1);
    expect(v.scale).toBe(theirs.scale);
    expect(v.x + 240 * v.scale).toBeGreaterThanOrEqual(32 - 0.01);
    expect(v.y + 180 * v.scale).toBeGreaterThanOrEqual(32 - 0.01);
    expect(s.glide()).toBeUndefined();
    expect(s.states.at(-1)!.fitted).toBe(false);
  });

  it("and when it shrinks under a drag after its last move, draws the view held in the frame once the drag ends", () => {
    const s = stage();
    s.attach();
    for (let i = 0; i < 3; i++) s.button("in").click();
    s.pointer("pointerdown", 1, [10, 10]);
    s.pointer("pointermove", 1, [-5000, -5000]);
    const theirs = s.view();
    s.sizes.content = [240, 180];
    s.resize();
    // not moved from under the hand
    expect(s.view()).toEqual(theirs);
    s.pointer("pointerup", 1, [-5000, -5000]);
    const kept = keepInFrame(theirs, [400, 300], [240, 180]);
    expect(s.view().x).toBeCloseTo(kept.x, 1);
    expect(s.view().y).toBeCloseTo(kept.y, 1);
    expect(s.view().scale).toBe(theirs.scale);
    expect(s.glide()).toBeUndefined();
    expect(s.states.at(-1)!.fitted).toBe(false);
  });

  it("forgets a press let go outside the frame", async () => {
    const s = stage();
    const ship = s.thing("ship", [600, 400]);
    s.frame.setAttribute("data-spotlight", "ship");
    s.attach();
    s.pointer("pointerdown", 1, [2, 2]);
    // the pointer left the frame by a pixel or two, and was let go there
    s.pointer("pointerup", 1, [-3, -3], document.body);
    ship.getBoundingClientRect = () => {
      const v = s.view();
      return box(100 + v.x + 100 * v.scale, 50 + v.y + 200 * v.scale, 40 * v.scale, 40 * v.scale);
    };
    ship.setAttribute("transform", "translate(100 200)");
    await nextFrame();
    expect(under(s.view(), [200, 150])[0]).toBeCloseTo(120, 1);
  });

  it("brings what a key moved focus to into the frame where a glide under way is going", async () => {
    const s = stage();
    const left = s.thing("intake", [20, 280]);
    s.thing("ship", [700, 280]);
    s.attach();
    // a spotlight sets off for the far end: drawn at the fit still, where `intake` is in the frame
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    expect(s.glide()).toBe("view");
    const lit = s.view();
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
      el === s.content ? ({ transform: "matrix(0.5, 0, 0, 0.5, 0, 0)" } as CSSStyleDeclaration) : real(el, pseudo),
    );
    // where it is drawn this moment, not where its box says the view will put it
    left.getBoundingClientRect = () => box(100 + 20 * 0.5, 50 + 280 * 0.5, 20, 20);
    s.keydown(left, "Tab");
    left.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    // the view goes where `intake` stays in sight, not on to the spotlight, which would leave it out
    expect(s.view()).not.toEqual(lit);
    const v = s.view();
    const [x, y] = [20 * v.scale + v.x, 280 * v.scale + v.y];
    expect(x).toBeGreaterThanOrEqual(8 - 0.01);
    expect(y).toBeGreaterThanOrEqual(8 - 0.01);
    expect(x + 40 * v.scale).toBeLessThanOrEqual(400 - 8 + 0.01);
    expect(y + 40 * v.scale).toBeLessThanOrEqual(300 - 8 + 0.01);
    vi.restoreAllMocks();
    // a glide that keeps it in sight goes on
    const t = stage();
    const near = t.thing("near", [620, 380]);
    t.thing("ship", [600, 400]);
    t.attach();
    t.frame.setAttribute("data-spotlight", "ship");
    await settle();
    const going = t.view();
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
      el === t.content ? ({ transform: "matrix(0.5, 0, 0, 0.5, 0, 0)" } as CSSStyleDeclaration) : real(el, pseudo),
    );
    near.getBoundingClientRect = () => box(100 + 620 * 0.5, 50 + 380 * 0.5, 20, 20);
    t.keydown(near, "Tab");
    near.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(t.view()).toEqual(going);
    expect(t.glide()).toBe("view");
    vi.restoreAllMocks();
  });

  it("after cleanup nothing answers, and the content lies as it did", async () => {
    const s = stage();
    s.thing("ship", [600, 400]);
    const off = s.attach();
    s.pointer("pointerdown", 1, [50, 50]);
    s.pointer("pointermove", 1, [90, 90]);
    off();
    expect(s.content.style.transform).toBe("");
    expect(s.content.style.getPropertyValue("--pan-zoom-scale")).toBe("");
    expect(s.frame.hasAttribute("data-dragging")).toBe(false);
    expect(s.glide()).toBeUndefined();
    const told = s.states.length;
    const event = s.wheel([200, 150], { deltaY: 40 });
    expect(event.defaultPrevented).toBe(false);
    s.button("in").click();
    s.keydown(s.button("in"), "ArrowLeft");
    s.pointer("pointermove", 1, [200, 200]);
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    expect(s.content.style.transform).toBe("");
    expect(s.states.length).toBe(told);
  });
});

describe("attachPanZoom follows a spotlit thing that moves round a loop", () => {
  /**
   * A stage whose animation frames and clock the test turns: `flush()` runs the frames asked for, `clock.now` is the
   * page's time in ms. `cart(id, at)` puts something in the content as a mover is drawn: copies that each carry the id,
   * in a carrier that loops round its route (an animation without end, moving it), only `shown` of them visible.
   */
  function looping() {
    const s = stage();
    const frames = new Map<number, FrameRequestCallback>();
    let next = 1;
    const asked = { count: 0 };
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((fn) => {
      asked.count++;
      frames.set(next, fn);
      return next++;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void frames.delete(id));
    const clock = { now: 0 };
    vi.spyOn(performance, "now").mockImplementation(() => clock.now);
    class Effect {
      constructor(public moves = true) {}
      getComputedTiming() {
        return { iterations: Infinity, endTime: Infinity };
      }
      getKeyframes() {
        return this.moves
          ? [
              { offset: 0, offsetDistance: "0%" },
              { offset: 1, offsetDistance: "100%" },
            ]
          : [{ offset: 0, visibility: "hidden" }];
      }
    }
    vi.stubGlobal("KeyframeEffect", Effect);
    const state = { at: [100, 100] as PanZoomPoint, size: [40, 40] as PanZoomPoint, play: "running" };
    /** `where`: where this one is, when it is not the one `state` moves (a second mover). */
    const cart = (id: string, copies = 3, shown = 1, where: { at: PanZoomPoint; size: PanZoomPoint } = state) =>
      Array.from({ length: copies }, (_, k) => {
        const carrier = s.content.appendChild(document.createElement("div"));
        // its route and the copy's showing: only the route moves it
        const loops = [new Effect(true), new Effect(false)].map((effect) => ({
          effect,
          get playState() {
            return state.play;
          },
        }));
        carrier.getAnimations = () => loops as unknown as Animation[];
        const el = carrier.appendChild(document.createElement("span"));
        el.setAttribute("data-select", id);
        el.setAttribute("aria-hidden", "true");
        if (k !== shown) el.style.visibility = "hidden";
        // a hidden copy stands elsewhere, as one drawn for another stretch of the route might be measured
        el.getBoundingClientRect = () => {
          const v = s.view();
          const [x, y] = k === shown ? where.at : [700, 500];
          return box(100 + v.x + x * v.scale, 50 + v.y + y * v.scale, where.size[0] * v.scale, where.size[1] * v.scale);
        };
        return el;
      });
    const flush = () => {
      const due = [...frames.values()];
      frames.clear();
      due.forEach((fn) => fn(clock.now));
    };
    /** The point of the content in the middle of the frame. */
    const middle = () => under(s.view(), [200, 150]);
    return { ...s, cart, state, flush, clock, frames, asked, middle };
  }

  it("moves in on the copy shown, then keeps it in the middle every frame, at one scale, without a glide", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    // moving in from the fit, by the frame's own steps rather than a glide that would leave it behind
    expect(s.glide()).toBeUndefined();
    expect(s.frames.size).toBe(1);
    const scale = 0.5 * 2.5;
    for (let t = 100; t <= 1400; t += 100) {
      s.clock.now = t;
      s.state.at = [100 + t / 4, 100 + t / 10];
      s.flush();
      expect(s.frames.size, `${t} ms`).toBe(1);
    }
    expect(s.view().scale).toBeCloseTo(scale, 5);
    expect(s.middle()[0]).toBeCloseTo(100 + 1400 / 4 + 20, 1);
    expect(s.middle()[1]).toBeCloseTo(100 + 140 + 20, 1);
    // larger as it turns a corner: the view follows it, and does not zoom
    s.state.size = [80, 60];
    s.state.at = [300, 200];
    s.clock.now = 1500;
    s.flush();
    expect(s.view().scale).toBeCloseTo(scale, 5);
    expect(s.middle()[0]).toBeCloseTo(340, 1);
    expect(s.middle()[1]).toBeCloseTo(230, 1);
    expect(s.glide()).toBeUndefined();
    expect(s.states.at(-1)).toEqual({ scale, fitted: true });
  });

  it("spotlit from one mover to another, chooses the scale again and eases over to it", async () => {
    const s = looping();
    s.cart("cart");
    s.cart("drone");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    expect(s.view().scale).toBeCloseTo(1.25, 5);
    // the other one: larger, and elsewhere
    s.state.size = [300, 240];
    s.state.at = [400, 300];
    s.frame.setAttribute("data-spotlight", "drone");
    await settle();
    s.clock.now = 1100;
    s.flush();
    // on its way, not there at a jump
    expect(s.middle()[0]).toBeLessThan(540);
    s.clock.now = 2000;
    s.flush();
    expect(s.view().scale).toBeLessThan(1.25);
    expect(s.middle()[0]).toBeCloseTo(550, 1);
    expect(s.middle()[1]).toBeCloseTo(420, 1);
  });

  it("eases in over the 700 ms of a view's glide, from where the view was", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.state.at = [400, 300];
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    const seen: number[] = [];
    for (let t = 0; t <= 800; t += 100) {
      s.clock.now = t;
      s.flush();
      seen.push(s.view().scale);
    }
    // from the fit (0.5) to 2.5 times it, never past, there by 700 ms; told once, where it is going, as a glide is
    for (let k = 1; k < seen.length; k++) expect(seen[k]).toBeGreaterThanOrEqual(seen[k - 1] - 1e-9);
    expect(s.states.filter((t) => t.scale !== 0.5)).toEqual([{ scale: 1.25, fitted: true }]);
    expect(seen[1]).toBeGreaterThan(0.5);
    expect(seen[1]).toBeLessThan(1.25);
    expect(seen[7]).toBeCloseTo(1.25, 5);
    expect(s.middle()[0]).toBeCloseTo(420, 1);
  });

  it("stops at once when the reader takes the view, and goes on from Fit", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    s.pointer("pointerdown", 1, [50, 50]);
    // a press only: the view stays where it is while it is held, and the loop goes on
    s.state.at = [150, 120];
    s.clock.now = 1100;
    const held = s.view();
    s.flush();
    expect(s.view()).toEqual(held);
    expect(s.frames.size).toBe(1);
    s.pointer("pointermove", 1, [90, 90]);
    expect(s.frames.size).toBe(0);
    s.pointer("pointerup", 1, [90, 90]);
    const theirs = s.view();
    s.state.at = [500, 300];
    s.clock.now = 1200;
    s.flush();
    await settle();
    expect(s.view()).toEqual(theirs);
    expect(s.frames.size).toBe(0);
    // given back: it moves in on the thing again, and follows it
    s.button("fit").click();
    expect(s.frames.size).toBe(1);
    s.clock.now = 2000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(520, 1);
    expect(s.middle()[1]).toBeCloseTo(320, 1);
  });

  it("a press that stays put lets it go on, moving in again from where it held the view", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    s.pointer("pointerdown", 1, [50, 50]);
    s.state.at = [400, 300];
    s.clock.now = 1100;
    s.flush();
    s.pointer("pointerup", 1, [50, 50]);
    s.clock.now = 1200;
    s.flush();
    // on its way back to it, not there at a jump
    expect(s.middle()[0]).toBeGreaterThan(120);
    expect(s.middle()[0]).toBeLessThan(420);
    s.clock.now = 2000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(420, 1);
  });

  it("stops when the spotlight goes, gliding back to the fit; when the thing stops, framing it where it stands", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    s.frame.removeAttribute("data-spotlight");
    await settle();
    // (the one frame any change of spotlight looks again in, which finds nothing to do)
    s.flush();
    expect(s.frames.size).toBe(0);
    expect(s.view()).toEqual(FIT);
    expect(s.glide()).toBe("view");
    // stopped (held where it is: its loops paused), the frame moves in on where it stands, with a glide, once
    s.state.at = [600, 100];
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    expect(s.frames.size).toBe(1);
    s.state.play = "paused";
    s.clock.now = 2000;
    s.flush();
    await settle();
    // (and looks once more in the next frame, for where it comes to rest: where it is)
    expect(s.frames.size).toBe(1);
    s.flush();
    expect(s.frames.size).toBe(0);
    expect(s.middle()[0]).toBeCloseTo(620, 1);
    expect(s.middle()[1]).toBeCloseTo(120, 1);
    // set going again (the renderer changes it), it is followed again
    s.state.play = "running";
    s.content.lastElementChild!.setAttribute("style", "");
    await settle();
    s.flush();
    expect(s.frames.size).toBe(1);
  });

  it("nothing runs while nothing is spotlit, nor for a thing that does not loop, nor once cleaned up", async () => {
    const s = looping();
    s.cart("cart");
    s.thing("ship", [300, 300]);
    const off = s.attach();
    await settle();
    expect(s.frames.size).toBe(0);
    s.frame.setAttribute("data-spotlight", "ship");
    await settle();
    s.flush();
    await settle();
    expect(s.frames.size).toBe(0);
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    expect(s.frames.size).toBe(1);
    off();
    expect(s.frames.size).toBe(0);
  });

  it("follows nothing while the frame is scrolled out of sight, and moves in on the thing when it comes back", async () => {
    const s = looping();
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(fn: typeof seen) {
          seen = fn;
        }
        observe() {}
        disconnect() {}
      },
    );
    s.cart("cart");
    const off = s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    expect(s.frames.size).toBe(1);
    seen!([{ isIntersecting: false }]);
    expect(s.frames.size).toBe(0);
    // spotlit afresh, or the content changing, while out of sight: still nothing runs
    s.frame.setAttribute("data-spotlight", "cart");
    s.content.lastElementChild!.setAttribute("style", "");
    await settle();
    s.flush();
    expect(s.frames.size).toBe(0);
    // in sight again: it moves in on where the thing is now, and follows it
    s.state.at = [500, 300];
    seen!([{ isIntersecting: true }]);
    expect(s.frames.size).toBe(1);
    s.clock.now = 1100;
    s.flush();
    expect(s.middle()[0]).toBeLessThan(510);
    s.clock.now = 2000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(520, 1);
    off();
    expect(s.frames.size).toBe(0);
  });

  it("shown from a hidden box, is on the thing from the first frame, before it is said to be in sight, and follows without a glide", async () => {
    const s = looping();
    let seen: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(fn: typeof seen) {
          seen = fn;
        }
        observe() {
          observed++;
        }
        unobserve() {}
        disconnect() {}
      },
    );
    let observed = 0;
    // in a closed Collapsible, spotlit: nothing has a size, and the observer says it is out of sight
    s.sizes.frame = [0, 0];
    s.sizes.content = [0, 0];
    s.cart("cart");
    s.frame.setAttribute("data-spotlight", "cart");
    const off = s.attach();
    seen!([{ isIntersecting: false }]);
    await settle();
    s.flush();
    expect(s.frames.size).toBe(0);
    const open = () => {
      s.sizes.frame = [400, 300];
      s.sizes.content = [800, 600];
      s.resize();
    };
    const close = () => {
      s.sizes.frame = [0, 0];
      s.sizes.content = [0, 0];
      s.resize();
      seen!([{ isIntersecting: false }]);
    };
    for (const at of [
      [100, 100],
      [500, 300],
    ] as PanZoomPoint[]) {
      s.state.at = at;
      // opened: drawn on it at once, at the scale it is followed at, before any frame and before the observer says so
      open();
      expect(s.view().scale, `opened at ${at}`).toBeCloseTo(1.25, 5);
      expect(s.middle()[0]).toBeCloseTo(at[0] + 20, 1);
      expect(s.middle()[1]).toBeCloseTo(at[1] + 20, 1);
      expect(s.glide()).toBeUndefined();
      expect(s.states.at(-1)).toEqual({ scale: 1.25, fitted: true });
      expect(s.frames.size).toBe(0);
      // said to be in sight once that frame is painted: followed from where it is, with no glide in from anywhere
      s.state.at = [at[0] + 10, at[1]];
      seen!([{ isIntersecting: true }]);
      expect(s.frames.size).toBe(1);
      expect(s.middle()[0]).toBeCloseTo(at[0] + 30, 1);
      s.clock.now += 100;
      s.state.at = [at[0] + 20, at[1] + 5];
      s.flush();
      expect(s.view().scale).toBeCloseTo(1.25, 5);
      expect(s.middle()[0]).toBeCloseTo(at[0] + 40, 1);
      expect(s.middle()[1]).toBeCloseTo(at[1] + 25, 1);
      s.clock.now += 1000;
      s.flush();
      close();
      s.flush();
      expect(s.frames.size).toBe(0);
    }
    // opened where nobody sees it (below the fold): drawn on it, the observer asked again, and still no frame runs
    s.state.at = [300, 200];
    const asked = observed;
    open();
    expect(s.middle()[0]).toBeCloseTo(320, 1);
    expect(observed).toBe(asked + 1);
    seen!([{ isIntersecting: false }]);
    await settle();
    s.flush();
    expect(s.frames.size).toBe(0);
    // scrolled in later: it moves in on the thing from the view it was drawn at, as a frame scrolled back does
    s.state.at = [500, 300];
    seen!([{ isIntersecting: true }]);
    expect(s.middle()[0]).toBeCloseTo(320, 1);
    s.clock.now += 100;
    s.flush();
    expect(s.middle()[0]).toBeGreaterThan(330);
    expect(s.middle()[0]).toBeLessThan(510);
    s.clock.now += 1000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(520, 1);
    off();
  });

  it("stops while the tab or the frame is hidden, and moves in on where the thing is when shown again", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    let hidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(s.frames.size).toBe(0);
    s.state.at = [500, 400];
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(s.frames.size).toBe(1);
    s.clock.now = 2000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(520, 1);
    // a frame drawn at no size (a closed Collapsible)
    s.sizes.frame = [0, 0];
    s.flush();
    expect(s.frames.size).toBe(0);
    s.sizes.frame = [400, 300];
    s.resize();
    expect(s.frames.size).toBe(1);
    delete (document as { hidden?: boolean }).hidden;
  });

  it("follows the mover, not a label that selects the same id and stands where it is", async () => {
    const s = looping();
    s.cart("cart");
    // the button the reader chose it by, far from where the cart is
    s.thing("cart", [20, 540]);
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    for (let t = 100; t <= 1200; t += 100) {
      s.clock.now = t;
      s.state.at = [100 + t / 4, 100];
      s.flush();
    }
    expect(s.view().scale).toBeCloseTo(1.25, 5);
    expect(s.middle()[0]).toBeCloseTo(100 + 1200 / 4 + 20, 1);
    expect(s.middle()[1]).toBeCloseTo(120, 1);
  });

  it("sets off after a mover again when motion is no longer reduced, with nothing in the content changed", async () => {
    const changes: (() => void)[] = [];
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_: string, fn: () => void) => changes.push(fn),
      removeEventListener: (_: string, fn: () => void) => changes.splice(changes.indexOf(fn), 1),
    }));
    const s = looping();
    s.cart("cart");
    // reduced: its loop is taken away, and it stands where it is
    s.state.play = "idle";
    const off = s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.flush();
    expect(s.frames.size).toBe(0);
    expect(changes.length).toBe(1);
    // no longer reduced: it loops again, and the frame follows it
    s.state.play = "running";
    changes.forEach((fn) => fn());
    expect(s.frames.size).toBe(1);
    s.clock.now = 100;
    s.flush();
    expect(s.frames.size).toBe(1);
    s.state.at = [400, 300];
    s.clock.now = 1000;
    s.flush();
    expect(s.middle()[0]).toBeCloseTo(420, 1);
    off();
    expect(changes.length).toBe(0);
  });

  it("looks once more in the frame after its loop goes, and frames it where it comes to rest", async () => {
    const s = looping();
    s.cart("cart");
    s.attach();
    s.frame.setAttribute("data-spotlight", "cart");
    await settle();
    s.clock.now = 1000;
    s.flush();
    // its loop taken away (motion reduced) while it is still drawn where it was: the follow ends there
    s.state.play = "idle";
    s.clock.now = 1300;
    s.flush();
    // drawn at its still place a frame later, with nothing in the content changed
    s.state.at = [500, 400];
    s.flush();
    expect(s.glide()).toBe("view");
    expect(s.middle()[0]).toBeCloseTo(520, 1);
    expect(s.middle()[1]).toBeCloseTo(420, 1);
    s.flush();
    expect(s.frames.size).toBe(0);
  });
});
