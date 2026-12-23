// @vitest-environment jsdom
// Layout pieces: the follow controller, the frame, panel and dialog recipes, and the menu's side, ticks and rules.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DIALOG } from "../src/core/ui/dialog";
import { attachFollow, followClass, scrollIntoViewWithin, scrollToEnd } from "../src/core/ui/follow";
import { APP_FRAME } from "../src/core/ui/frame";
import { isPinnedToBottom } from "../src/core/ui/log-stream";
import { attachMenu, menu } from "../src/core/ui/menu";
import { PANEL } from "../src/core/ui/panel";
import { TABS } from "../src/core/ui/tabs";
import { toHtml } from "../src/core/vnode";

const disposers: (() => void)[] = [];
afterEach(() => {
  disposers.splice(0).forEach((off) => off());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const classes = (s: string) => s.split(/\s+/);
/** Mutation observers report in a microtask; a timer turn is safely after it. */
const settle = () => new Promise((r) => setTimeout(r));

/** A scroll container with a layout jsdom does not have: 100 px tall, content as tall as `grow` has made it. */
function scroller(content = 400) {
  const el = document.body.appendChild(document.createElement("div"));
  let height = content;
  let client = 100;
  let top = 0;
  const clamp = (v: number) => Math.max(0, Math.min(v, height - client));
  Object.defineProperties(el, {
    clientHeight: { get: () => client },
    scrollHeight: { get: () => Math.max(height, client) },
    scrollTop: { get: () => top, set: (v: number) => (top = clamp(v)) },
  });
  return {
    el,
    /** Content gets taller, as it does when a child is added or text arrives (or shorter, with a negative number). */
    grow: (by: number) => {
      height += by;
      top = clamp(top); // a browser does not leave the position past the new end, and sends no event for it at 0
    },
    /** The container is taken out of layout (`display: none`): everything measures 0. */
    hide: () => {
      client = 0;
      height = 0;
      top = 0;
    },
    /** The reader moves the scroll position themselves. */
    readerScrollsTo: (to: number) => {
      el.scrollTop = to;
      el.dispatchEvent(new Event("scroll"));
    },
    atEnd: () => el.scrollTop === height - 100,
  };
}
function follow(s: ReturnType<typeof scroller>, threshold?: number) {
  const onPinnedChange = vi.fn();
  const off = attachFollow(s.el, { onPinnedChange, threshold });
  disposers.push(off);
  return { onPinnedChange, off };
}

describe("attachFollow", () => {
  it("starts at the end without reporting a change", () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("follows a child that is appended while the reader is at the end", async () => {
    const s = scroller();
    follow(s);
    s.grow(60);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(360);
  });
  it("follows text that grows inside an existing child, where no child is added", async () => {
    const s = scroller();
    const message = s.el.appendChild(document.createElement("p"));
    const text = message.appendChild(document.createTextNode("Thinking"));
    follow(s);
    s.grow(40);
    text.data += " about it for a while";
    await settle();
    expect(s.el.scrollTop).toBe(340);
    s.grow(20);
    message.append(" and then some");
    await settle();
    expect(s.el.scrollTop).toBe(360);
  });
  it("leaves a reader who scrolled up alone, and tells the app once", async () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(120);
    s.readerScrollsTo(80);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    s.grow(60);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(80);
  });
  it("stays with a reader who is short of the end only because the content just grew", async () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    s.grow(500);
    // a scroll event that is not a move away from the end (the scrollbar adjusting) must not unpin
    s.el.dispatchEvent(new Event("scroll"));
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("picks up again when the reader returns to the end", async () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(50);
    s.readerScrollsTo(290); // within the default 24 px of the end (300)
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(30);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
  it("scrollToEnd brings the reader back and following resumes, even before the scroll has arrived", async () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(0);
    scrollToEnd(s.el);
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(80);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(380);
  });
  it("threshold decides how close to the end still counts; the default is the log's own 24 px", () => {
    const near = scroller();
    const a = follow(near);
    near.readerScrollsTo(250);
    near.readerScrollsTo(277); // 23 px short
    expect(a.onPinnedChange.mock.calls).toEqual([[false], [true]]);
    expect(isPinnedToBottom({ scrollHeight: 400, scrollTop: 277, clientHeight: 100 })).toBe(true);
    expect(isPinnedToBottom({ scrollHeight: 400, scrollTop: 276, clientHeight: 100 })).toBe(false);

    const strict = scroller();
    const b = follow(strict, 2);
    strict.readerScrollsTo(250);
    strict.readerScrollsTo(277);
    expect(b.onPinnedChange.mock.calls).toEqual([[false]]);
    strict.readerScrollsTo(299);
    expect(b.onPinnedChange.mock.calls).toEqual([[false], [true]]);

    const loose = scroller();
    const c = follow(loose, 120);
    loose.readerScrollsTo(200); // 100 px short is still "at the end" here
    expect(c.onPinnedChange).not.toHaveBeenCalled();
  });
  it("picks up again when the content shrinks back to a reader who had left: a cleared transcript", async () => {
    const s = scroller();
    s.el.append(document.createElement("p"), document.createElement("p"));
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(0);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    // everything is removed: the reader is at the end of nothing, and their position (0) did not change
    s.grow(-400);
    s.el.replaceChildren();
    await settle();
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(300);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(s.el.scrollTop).toBe(200);
  });
  it("a last message that collapses under a reader just short of the end brings them back into following", async () => {
    const s = scroller();
    const last = s.el.appendChild(document.createElement("p"));
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(260); // 40 px short
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    s.grow(-30); // now 10 px short, without having moved
    last.textContent = "done";
    await settle();
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(80);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
  it("content that grows never brings a reader back, and neither does a container that is hidden", async () => {
    const s = scroller();
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(100);
    s.grow(40);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(100);
    s.hide(); // display: none measures 0 everywhere, which must not read as "at the end"
    s.el.append(document.createElement("p"));
    await settle();
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("a threshold of 0 still lets a reader who went all the way back to the end be followed again", () => {
    const s = scroller();
    const { onPinnedChange } = follow(s, 0);
    s.readerScrollsTo(250);
    s.readerScrollsTo(298);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    s.readerScrollsTo(300);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
  });
  it("reads the threshold when it checks, so a getter can change it without attaching again", () => {
    const s = scroller();
    const options = { threshold: 24, onPinnedChange: vi.fn() };
    disposers.push(attachFollow(s.el, options));
    s.readerScrollsTo(100);
    expect(options.onPinnedChange.mock.calls).toEqual([[false]]);
    options.threshold = 150;
    s.readerScrollsTo(160); // 140 px short: at the end by the new measure
    expect(options.onPinnedChange.mock.calls).toEqual([[false], [true]]);
  });
  it("after cleanup it neither follows nor reports, and scrollToEnd no longer pins", async () => {
    const s = scroller();
    const { onPinnedChange, off } = follow(s);
    off();
    s.grow(60);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(300);
    s.readerScrollsTo(0);
    scrollToEnd(s.el);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("a reader who had left when it was cleaned up is not reported as back by a later scrollToEnd", () => {
    const s = scroller();
    const { onPinnedChange, off } = follow(s);
    s.readerScrollsTo(0);
    off();
    scrollToEnd(s.el);
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("attached twice (an effect that runs twice): cleaning up the first leaves the second in charge", async () => {
    const s = scroller();
    const first = follow(s);
    const second = follow(s);
    first.off();
    s.readerScrollsTo(0);
    expect(first.onPinnedChange).not.toHaveBeenCalled();
    scrollToEnd(s.el);
    expect(second.onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(50);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });

  describe("where the browser has ResizeObserver", () => {
    class FakeResizeObserver {
      static all: FakeResizeObserver[] = [];
      observed = new Set<Element>();
      disconnected = false;
      constructor(readonly notify: () => void) {
        FakeResizeObserver.all.push(this);
      }
      observe(el: Element) {
        this.observed.add(el);
      }
      unobserve(el: Element) {
        this.observed.delete(el);
      }
      disconnect() {
        this.disconnected = true;
        this.observed.clear();
      }
    }
    const setup = () => {
      FakeResizeObserver.all = [];
      vi.stubGlobal("ResizeObserver", FakeResizeObserver);
      const s = scroller();
      const first = s.el.appendChild(document.createElement("p"));
      const f = follow(s);
      return { s, first, sizes: FakeResizeObserver.all[0], ...f };
    };
    it("follows a size change that is not a DOM change (an image arriving)", () => {
      const { s, sizes } = setup();
      s.grow(200);
      sizes.notify();
      expect(s.el.scrollTop).toBe(500);
      s.readerScrollsTo(100);
      s.grow(200);
      sizes.notify();
      expect(s.el.scrollTop).toBe(100);
    });
    it("watches the container and each child as it comes and goes, and lets go of everything on cleanup", async () => {
      const { s, first, sizes, off } = setup();
      expect([...sizes.observed]).toEqual([s.el, first]);
      const second = s.el.appendChild(document.createElement("p"));
      second.append(document.createElement("span")); // deeper nodes are not watched one by one
      first.remove();
      await settle();
      expect([...sizes.observed]).toEqual([s.el, second]);
      off();
      expect(sizes.disconnected).toBe(true);
    });
  });
});

describe("attachFollow: hold", () => {
  it("while held, new content does not move the reader, and they are still counted as following", async () => {
    const s = scroller();
    const onPinnedChange = vi.fn();
    let held = true;
    disposers.push(attachFollow(s.el, { onPinnedChange, hold: () => held }));
    expect(s.el.scrollTop).toBe(300);
    s.grow(80);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange).not.toHaveBeenCalled();

    held = false;
    await settle();
    expect(s.el.scrollTop).toBe(300); // nothing changed, so nothing moves
    s.grow(20);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("a held reader who scrolls up has left, and one who scrolls down a little has not", async () => {
    const s = scroller();
    const onPinnedChange = vi.fn();
    let held = true;
    disposers.push(attachFollow(s.el, { onPinnedChange, hold: () => held }));
    s.grow(200);
    s.el.append(document.createElement("p"));
    await settle();
    s.readerScrollsTo(340); // down, still 160 px short of the end
    expect(onPinnedChange).not.toHaveBeenCalled();
    held = false;
    s.grow(10);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);

    held = true;
    s.readerScrollsTo(100);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    held = false;
    s.grow(10);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(100);
  });
  it("only the answer true holds: a function that returns nothing does not", async () => {
    const s = scroller();
    disposers.push(attachFollow(s.el, { hold: (() => undefined) as unknown as () => boolean }));
    s.grow(50);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
});

describe("attachFollow: a disclosure the reader opens inside it", () => {
  /** A scroller holding one `<details>`; `press()` is a click on its summary, which toggles it and changes the height. */
  function withDetails(by: number) {
    const s = scroller();
    const details = s.el.appendChild(document.createElement("details"));
    const summary = details.appendChild(document.createElement("summary"));
    const word = summary.appendChild(document.createElement("span"));
    details.append("body");
    return {
      s,
      details,
      summary,
      /** jsdom toggles `open` on the click, as a browser does; the height change is ours to make. */
      press: (target: Element = word) => {
        const was = details.open;
        target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        if (details.open !== was) s.grow(details.open ? by : -by);
      },
    };
  }
  it("jsdom toggles a details on a click on its summary (what these tests lean on)", () => {
    const { details, press } = withDetails(100);
    press();
    expect(details.open).toBe(true);
  });
  it("opening one at the end leaves the reader where they were, and they are no longer following", async () => {
    const { s, details, press } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    details.dispatchEvent(new Event("toggle"));
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    // and what arrives next does not pull them down
    s.grow(40);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(300);
  });
  it("the first change after the press settles it too (the size observer usually gets there before `toggle`)", async () => {
    const { s, press } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    s.el.append(document.createElement("p")); // any observed change stands in for the resize
    await settle();
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("opening one that still leaves the reader at the end keeps following", async () => {
    const { s, details, press } = withDetails(10); // 10 px more: inside the 24 px that count as the end
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    details.dispatchEvent(new Event("toggle"));
    expect(onPinnedChange).not.toHaveBeenCalled();
    s.grow(60);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
  it("closing one brings the end back to the reader, who is followed again", async () => {
    const { s, details, press } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    details.dispatchEvent(new Event("toggle"));
    press();
    details.dispatchEvent(new Event("toggle"));
    expect(details.open).toBe(false);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(60);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
  it("a press that toggles nothing (the app prevented it) does not stop the following", async () => {
    const { s, summary, details, press } = withDetails(200);
    summary.addEventListener("click", (e) => e.preventDefault());
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    expect(details.open).toBe(false);
    s.grow(70);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("a press that toggled nothing is forgotten: the same details opened by the app later is followed", async () => {
    // a link or a button inside the summary takes the click and the details stays as it is
    const { s, summary, details, press } = withDetails(200);
    const inner = summary.appendChild(document.createElement("button"));
    inner.addEventListener("click", (e) => e.preventDefault());
    const { onPinnedChange } = follow(s);
    await settle();
    press(inner);
    expect(details.open).toBe(false);
    await settle();
    // much later the view opens it (a tool that now needs the reader) and its output arrives
    details.open = true;
    s.grow(200);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("a press the app answers itself in the same turn (a controlled disclosure) still counts as the reader's", async () => {
    const { s, summary, details } = withDetails(200);
    summary.addEventListener("click", (e) => {
      e.preventDefault();
      queueMicrotask(() => {
        details.open = true;
        s.grow(200);
      });
    });
    const { onPinnedChange } = follow(s);
    await settle();
    summary.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await settle();
    details.dispatchEvent(new Event("toggle"));
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("a change seen between the click and the toggle does not lose the press", async () => {
    // in a browser a click handler that changes the transcript is observed before the browser toggles the details
    const { s, summary, details } = withDetails(200);
    summary.addEventListener("click", (e) => e.preventDefault());
    const { onPinnedChange } = follow(s);
    await settle();
    summary.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    s.el.append(document.createElement("p"));
    await Promise.resolve(); // the observer has reported; the details has not toggled yet
    details.open = true;
    s.grow(200);
    details.dispatchEvent(new Event("toggle"));
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("a toggle the browser reports a turn after the press is still the reader's", async () => {
    // the element is open straight after the click; `toggle` and the size observer can come after a timer has run
    const { s, details, press } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    // jsdom reports its own toggle before any timer runs: hold that one back, and report it late ourselves
    const hold = (e: Event) => e.stopImmediatePropagation();
    document.addEventListener("toggle", hold, true);
    press();
    await settle();
    await settle();
    document.removeEventListener("toggle", hold, true);
    details.dispatchEvent(new Event("toggle"));
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("puts the reader back where they pressed when the browser itself jumps into what they opened", async () => {
    // seen in Chromium: closing a long disclosure from inside it and opening it again restores the old position
    // (scroll anchoring), which is the end of what was opened; the scroll event for it comes later
    const { s, details, press } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    press();
    s.el.scrollTop = 500;
    details.dispatchEvent(new Event("toggle"));
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    s.el.dispatchEvent(new Event("scroll"));
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    // closing is never put back: the content got shorter and the browser moved them to what is left
    s.readerScrollsTo(500);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    press();
    details.dispatchEvent(new Event("toggle"));
    expect(s.el.scrollTop).toBe(300);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
  });
  it("a details the app opens (no press) is followed like any other content", async () => {
    const { s, details } = withDetails(200);
    const { onPinnedChange } = follow(s);
    await settle();
    details.open = true;
    s.grow(200);
    details.dispatchEvent(new Event("toggle"));
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("a click elsewhere, or on a summary outside the container, is not a press", async () => {
    const { s } = withDetails(200);
    const outside = document.body.appendChild(document.createElement("details"));
    const far = outside.appendChild(document.createElement("summary"));
    const { onPinnedChange } = follow(s);
    await settle();
    s.el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    far.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    s.grow(120);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
  it("cleanup removes every listener it added, with the same capture flag", () => {
    const { s, press } = withDetails(200);
    const added = vi.spyOn(s.el, "addEventListener");
    const removed = vi.spyOn(s.el, "removeEventListener");
    const { onPinnedChange, off } = follow(s);
    off();
    const capture = (o: unknown) => o === true || (typeof o === "object" && o !== null && "capture" in o && o.capture);
    const shape = (calls: unknown[][]) => calls.map(([type, fn, o]) => [type, fn, Boolean(capture(o))]);
    expect(added.mock.calls.length).toBe(3);
    expect(shape(removed.mock.calls)).toEqual(shape(added.mock.calls));
    press();
    expect(onPinnedChange).not.toHaveBeenCalled();
  });
});

describe("scrollIntoViewWithin", () => {
  /** A scroller whose box starts at y=50 with a border of `border` px; `at(el, top, height)` places a child in content coordinates. */
  function laidOut(border = 0) {
    const s = scroller(1000);
    Object.defineProperty(s.el, "clientTop", { get: () => border });
    s.el.getBoundingClientRect = () => new DOMRect(0, 50, 200, 100 + 2 * border);
    const at = (top: number, height: number) => {
      const child = s.el.appendChild(document.createElement("div"));
      child.getBoundingClientRect = () => new DOMRect(0, 50 + border + top - s.el.scrollTop, 200, height);
      return child;
    };
    return { s, at };
  }
  it("does not move for something already in view", () => {
    const { s, at } = laidOut();
    s.el.scrollTop = 400;
    scrollIntoViewWithin(s.el, at(420, 50));
    expect(s.el.scrollTop).toBe(400);
  });
  it("moves just far enough: up to show a start, down to show an end", () => {
    const { s, at } = laidOut();
    s.el.scrollTop = 400;
    scrollIntoViewWithin(s.el, at(380, 50));
    expect(s.el.scrollTop).toBe(380);
    scrollIntoViewWithin(s.el, at(470, 60));
    expect(s.el.scrollTop).toBe(430);
  });
  it("shows the start of something taller than the container, from either side", () => {
    const { s, at } = laidOut();
    s.el.scrollTop = 0;
    scrollIntoViewWithin(s.el, at(300, 250));
    expect(s.el.scrollTop).toBe(300);
    s.el.scrollTop = 800;
    scrollIntoViewWithin(s.el, at(300, 250));
    expect(s.el.scrollTop).toBe(300);
  });
  it("measures inside the container's border", () => {
    const { s, at } = laidOut(3);
    s.el.scrollTop = 400;
    scrollIntoViewWithin(s.el, at(400, 100));
    expect(s.el.scrollTop).toBe(400);
    scrollIntoViewWithin(s.el, at(399, 20));
    expect(s.el.scrollTop).toBe(399);
  });
  it("ignores a target that is not inside the container, the container itself, and geometry it cannot read", () => {
    const { s, at } = laidOut();
    s.el.scrollTop = 400;
    scrollIntoViewWithin(s.el, document.body);
    scrollIntoViewWithin(s.el, s.el);
    const broken = at(0, 10);
    broken.getBoundingClientRect = () => new DOMRect(0, NaN, 0, NaN);
    scrollIntoViewWithin(s.el, broken);
    expect(s.el.scrollTop).toBe(400);
  });
  it("a followed container stops following when this leaves the end, at once and not at the next scroll event", async () => {
    const { s, at } = laidOut();
    const { onPinnedChange } = follow(s);
    expect(s.el.scrollTop).toBe(900);
    scrollIntoViewWithin(s.el, at(200, 40));
    expect(s.el.scrollTop).toBe(200);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
    s.grow(50);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.el.scrollTop).toBe(200);
  });
  it("a reader who had left is not taken to be back at the end because the container is hidden", () => {
    const { s, at } = laidOut();
    const { onPinnedChange } = follow(s);
    s.readerScrollsTo(100);
    const target = at(100, 20);
    s.hide(); // display: none measures 0 everywhere
    scrollIntoViewWithin(s.el, target);
    expect(onPinnedChange.mock.calls).toEqual([[false]]);
  });
  it("a followed container keeps following when the target is at the end, and follows again when this reaches it", async () => {
    const { s, at } = laidOut();
    const { onPinnedChange } = follow(s);
    scrollIntoViewWithin(s.el, at(950, 50));
    expect(onPinnedChange).not.toHaveBeenCalled();
    s.readerScrollsTo(100);
    scrollIntoViewWithin(s.el, at(960, 40));
    expect(s.el.scrollTop).toBe(900);
    expect(onPinnedChange.mock.calls).toEqual([[false], [true]]);
    s.grow(30);
    s.el.append(document.createElement("p"));
    await settle();
    expect(s.atEnd()).toBe(true);
  });
});

describe("scrollToEnd", () => {
  const withMotion = (reduced: boolean) =>
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("prefers-reduced-motion") }));
  it("glides only when asked to and the reader has not asked for reduced motion", () => {
    const s = scroller();
    const scrollTo = vi.fn();
    s.el.scrollTo = scrollTo;
    withMotion(false);
    scrollToEnd(s.el, { smooth: true });
    expect(scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "smooth" });
    expect(s.el.scrollTop).toBe(0);

    scrollTo.mockClear();
    scrollToEnd(s.el);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(s.el.scrollTop).toBe(300);
  });
  it("jumps instead of gliding under prefers-reduced-motion", () => {
    const s = scroller();
    const scrollTo = vi.fn();
    s.el.scrollTo = scrollTo;
    withMotion(true);
    scrollToEnd(s.el, { smooth: true });
    expect(scrollTo).not.toHaveBeenCalled();
    expect(s.el.scrollTop).toBe(300);
  });
});

describe("followClass", () => {
  it("is a vertical scroller that can shrink inside a flex column and shows focus inside its own box", () => {
    expect(classes(followClass("flex-1"))).toEqual(
      expect.arrayContaining(["min-h-0", "overflow-y-auto", "focus-visible:focus-ring", "flex-1"]),
    );
  });
});

describe("APP_FRAME", () => {
  it("is a full-height column in which only the scroll region can scroll", () => {
    expect(classes(APP_FRAME.root())).toEqual(expect.arrayContaining(["flex", "h-dvh", "flex-col", "overflow-hidden"]));
    expect(classes(APP_FRAME.body)).toEqual(expect.arrayContaining(["flex", "min-h-0", "flex-1"]));
    expect(classes(APP_FRAME.main)).toEqual(
      expect.arrayContaining(["flex", "min-h-0", "min-w-0", "flex-1", "flex-col"]),
    );
    expect(classes(APP_FRAME.scroll)).toEqual(expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto"]));
    for (const fixed of [
      APP_FRAME.root(),
      APP_FRAME.bar,
      APP_FRAME.body,
      APP_FRAME.main,
      APP_FRAME.dock,
      APP_FRAME.fill,
    ])
      expect(fixed).not.toMatch(/overflow-(y-)?(auto|scroll)/);
  });
  it("a consumer's height replaces the viewport height (a frame shown inside a page)", () => {
    const root = classes(APP_FRAME.root("h-96"));
    expect(root).toContain("h-96");
    expect(root).not.toContain("h-dvh");
  });
  it("bar and dock do not shrink, carry their rule and keep clear of the phone's safe areas", () => {
    expect(classes(APP_FRAME.bar)).toEqual(
      expect.arrayContaining(["shrink-0", "border-b", "pt-[env(safe-area-inset-top)]"]),
    );
    expect(classes(APP_FRAME.dock)).toEqual(
      expect.arrayContaining(["shrink-0", "border-t", "pb-[env(safe-area-inset-bottom)]"]),
    );
  });
  it("the aside is hidden on a phone and sits on either edge with its rule towards the content", () => {
    expect(classes(APP_FRAME.aside())).toEqual(expect.arrayContaining(["hidden", "md:block", "shrink-0", "border-r"]));
    expect(classes(APP_FRAME.aside("right"))).toEqual(expect.arrayContaining(["order-last", "border-l"]));
    expect(classes(APP_FRAME.aside("right"))).not.toContain("border-r");
  });
  it("without its own scroller the content region is one cell its child fills", () => {
    expect(classes(APP_FRAME.fill)).toEqual(
      expect.arrayContaining(["grid", "min-h-0", "flex-1", "grid-rows-[minmax(0,1fr)]", "grid-cols-[minmax(0,1fr)]"]),
    );
  });
  it("containers are centred and come in a reading width and a page width", () => {
    expect(classes(APP_FRAME.container())).toEqual(expect.arrayContaining(["mx-auto", "w-full", "max-w-[1180px]"]));
    expect(classes(APP_FRAME.container("prose"))).toEqual(expect.arrayContaining(["mx-auto", "w-full", "max-w-3xl"]));
    expect(classes(APP_FRAME.container("prose", "py-6"))).toContain("py-6");
  });
});

describe("PANEL", () => {
  it("an ordinary panel is a block with a padded body", () => {
    expect(classes(PANEL.root())).not.toContain("flex");
    expect(classes(PANEL.body())).toContain("p-3.5");
    expect(classes(PANEL.body({ flush: true }))).not.toContain("p-3.5");
    expect(classes(PANEL.root({ grain: true, class: "h-64" }))).toEqual(expect.arrayContaining(["tx-grain", "h-64"]));
  });
  it("fill makes the body take the height that is left", () => {
    expect(classes(PANEL.root({ fill: true }))).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    expect(classes(PANEL.body({ fill: true }))).toEqual(expect.arrayContaining(["min-h-0", "flex-1"]));
    expect(classes(PANEL.body({ fill: true }))).not.toContain("overflow-y-auto");
  });
  it("a footer is kept on the bottom edge of a stretched panel: the body takes the space in between", () => {
    expect(classes(PANEL.root({ footer: true }))).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    expect(classes(PANEL.body({ footer: true }))).toContain("flex-1");
    expect(classes(PANEL.body({ footer: true }))).not.toContain("overflow-y-auto");
    expect(classes(PANEL.body({ footer: false }))).not.toContain("flex-1");
  });
  it("scroll implies fill and lets only the body scroll", () => {
    expect(classes(PANEL.root({ scroll: true }))).toEqual(expect.arrayContaining(["flex", "flex-col"]));
    expect(classes(PANEL.body({ scroll: true }))).toEqual(
      expect.arrayContaining(["min-h-0", "flex-1", "overflow-y-auto", "focus-visible:focus-ring"]),
    );
    expect(classes(PANEL.header)).toContain("shrink-0");
    expect(classes(PANEL.footer)).toEqual(expect.arrayContaining(["shrink-0", "border-t", "border-line"]));
  });
});

describe("DIALOG.root", () => {
  it("shows as a column only while open, so a closed dialog stays hidden and the body can scroll on its own", () => {
    const root = classes(DIALOG.root());
    expect(root).toEqual(expect.arrayContaining(["open:flex", "flex-col", "open:animate-enter"]));
    expect(root).not.toContain("flex");
    expect(root).not.toContain("block");
    expect(classes(DIALOG.body)).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto"]));
    expect(classes(DIALOG.header)).toContain("shrink-0");
    expect(classes(DIALOG.footer)).toContain("shrink-0");
  });
  it("is centred and no taller than the viewport by default", () => {
    for (const root of [DIALOG.root(), DIALOG.root({}), DIALOG.root({ side: "center" })])
      expect(classes(root)).toEqual(expect.arrayContaining(["m-auto", "max-h-[calc(100dvh-2rem)]", "rounded-sm"]));
  });
  it("still takes a class string, as it did before it had options", () => {
    const root = classes(DIALOG.root("w-[40rem]"));
    expect(root).toContain("w-[40rem]");
    expect(root).not.toContain("w-[min(32rem,calc(100vw-2rem))]");
    expect(root).toContain("m-auto");
    expect(DIALOG.root({ class: "w-[40rem]" })).toBe(DIALOG.root("w-[40rem]"));
  });
  it("right is a full-height sheet on the right edge", () => {
    const root = classes(DIALOG.root({ side: "right" }));
    expect(root).toEqual(expect.arrayContaining(["ml-auto", "mr-0", "h-dvh", "max-h-none", "sm:border-l", "w-full"]));
    expect(root.some((c) => c.startsWith("sm:w-"))).toBe(true);
    expect(root).not.toContain("m-auto");
    expect(root).not.toContain("rounded-sm");
  });
  it("bottom is a sheet on the bottom edge that keeps clear of the home indicator", () => {
    const root = classes(DIALOG.root({ side: "bottom", class: "max-h-96" }));
    expect(root).toEqual(
      expect.arrayContaining(["mt-auto", "mb-0", "w-full", "border-t", "pb-[env(safe-area-inset-bottom)]", "max-h-96"]),
    );
    expect(root).not.toContain("m-auto");
    expect(root).not.toContain("h-dvh");
  });
  it("every side keeps the modal look: a drawn edge, plate shadow, dimmed backdrop, the entering animation", () => {
    for (const side of ["center", "right", "bottom"] as const)
      expect(classes(DIALOG.root({ side }))).toEqual(
        expect.arrayContaining([
          "border-edge",
          "bg-surface",
          "shadow-plate",
          "backdrop:bg-ink/45",
          "open:animate-enter",
        ]),
      );
  });
});

describe("TABS", () => {
  it("a long list scrolls sideways instead of wrapping or squeezing its tabs", () => {
    expect(classes(TABS.list())).toContain("overflow-x-auto");
    expect(classes(TABS.tab())).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
  });
  it("draws the rule and the focus ring inside, where the scroll box cannot clip them", () => {
    expect(classes(TABS.list())).not.toContain("border-b");
    expect(classes(TABS.tab())).not.toContain("-mb-px");
    expect(classes(TABS.tab())).toEqual(
      expect.arrayContaining(["focus-visible:-outline-offset-2", "data-focus-visible:-outline-offset-2"]),
    );
  });
});

describe("menu: side, ticks and rules", () => {
  const mount = (props: Parameters<typeof menu>[0]) => {
    const root = document.body.appendChild(document.createElement("div"));
    root.innerHTML = toHtml(menu(props));
    const onSelect = vi.fn();
    disposers.push(attachMenu(root, { onSelect }));
    return {
      root,
      onSelect,
      trigger: root.querySelector<HTMLElement>("[data-menu-trigger]")!,
      list: root.querySelector<HTMLElement>("[role=menu]")!,
    };
  };
  const key = (k: string) =>
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const actions = [
    { id: "copy", label: "Copy" },
    { id: "retry", label: "Retry" },
  ];

  it("opens below its trigger by default and above it with side top", () => {
    const below = classes(mount({ label: "Actions", items: actions }).list.className);
    expect(below).toEqual(expect.arrayContaining(["top-full", "mt-1.5"]));
    expect(below).not.toContain("bottom-full");
    const above = classes(mount({ label: "Actions", items: actions, side: "top", align: "end" }).list.className);
    expect(above).toEqual(expect.arrayContaining(["bottom-full", "mb-1.5", "right-0"]));
    expect(above).not.toContain("top-full");
  });

  const modes = [
    { id: "ask", label: "Ask first", checked: false },
    { id: "auto", label: "Auto", checked: true },
    { id: "docs", label: "Read the docs", separator: true },
  ];
  it("a choice is a menuitemradio with aria-checked, and the current one carries a drawn tick", () => {
    const { list } = mount({ label: "Mode", items: modes });
    const [ask, auto, docs] = list.querySelectorAll("button");
    expect([ask, auto, docs].map((b) => b.getAttribute("role"))).toEqual([
      "menuitemradio",
      "menuitemradio",
      "menuitem",
    ]);
    expect([ask, auto, docs].map((b) => b.getAttribute("aria-checked"))).toEqual(["false", "true", null]);
    expect(auto.querySelectorAll("svg path")).toHaveLength(1);
    expect(ask.querySelectorAll("svg path")).toHaveLength(0);
  });
  it("items without a tick keep the slot, so every label starts in the same column", () => {
    const { list } = mount({ label: "Mode", items: modes });
    for (const b of list.querySelectorAll("button")) {
      expect(b.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(b.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
    }
  });
  it("choices of which none is current keep the slot too", () => {
    const { list } = mount({
      label: "Mode",
      items: [
        { id: "ask", label: "Ask first", checked: false },
        { id: "docs", label: "Read the docs" },
      ],
    });
    const [ask, docs] = list.querySelectorAll("button");
    expect(ask.getAttribute("aria-checked")).toBe("false");
    for (const b of [ask, docs]) expect(b.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(list.querySelector("path")).toBeNull();
  });
  it("a menu of plain actions has no tick slot at all", () => {
    const { list } = mount({ label: "Actions", items: actions });
    expect(list.querySelector("svg")).toBeNull();
    expect(list.querySelector("[aria-checked]")).toBeNull();
  });
  it("a separator is its own element before the item, never before the first one", () => {
    const { list } = mount({
      label: "Mode",
      items: [{ id: "first", label: "First", separator: true }, ...modes],
    });
    expect([...list.children].map((c) => c.getAttribute("role"))).toEqual([
      "menuitem",
      "menuitemradio",
      "menuitemradio",
      "separator",
      "menuitem",
    ]);
    expect(list.querySelector("[role=separator]")?.nextElementSibling?.textContent).toBe("Read the docs");
  });
  it("arrow keys move through choices and actions alike and step over the separator", () => {
    const { trigger } = mount({ label: "Mode", items: modes });
    trigger.click();
    expect(document.activeElement?.textContent).toBe("Ask first");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toBe("Auto");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toBe("Read the docs");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toBe("Ask first");
    key("End");
    expect(document.activeElement?.textContent).toBe("Read the docs");
    key("ArrowUp");
    expect(document.activeElement?.getAttribute("role")).toBe("menuitemradio");
  });
  it("choosing a menuitemradio reports its id and closes the menu; the separator reports nothing", () => {
    const { trigger, list, onSelect } = mount({ label: "Mode", items: modes });
    trigger.click();
    list.querySelector<HTMLElement>("[role=separator]")!.click();
    expect(onSelect).not.toHaveBeenCalled();
    expect(list.hasAttribute("data-open")).toBe(true);
    list.querySelector<HTMLElement>('[data-id="ask"] span')!.click();
    expect(onSelect.mock.calls).toEqual([["ask"]]);
    expect(list.hasAttribute("data-open")).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });
});
