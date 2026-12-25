/**
 * Kanban board, framework-free: `board()` draws it, `attachBoard()` adds drag-and-drop and keyboard moves to the
 * rendered DOM, and `moveCard()` is the pure state update. Shells wire the three together.
 */
import { cn } from "../cn";
import { STATUS_META, TONE_TEXT, type Tone } from "../status";
import { badgeClass, badgeTextClass, type BadgeOptions } from "./badge";
import { buttonClass } from "./button";
import { identityPlate } from "./identity-plate";
import { keepFocus } from "./keep-focus";
import { LINK_CLASS } from "./prose";
import { statusGlyph } from "./status-lamp";
import { type WorkOrder } from "./work-order-list";
import { h, type VNode } from "../vnode";

export interface BoardColumn {
  id: string;
  label: string;
  /** Work-in-progress limit. Going over it turns the count to the warn tone and adds a hatched bar. */
  limit?: number;
}

/** A badge on a card: a pull request, a review state, a build. */
export interface BoardBadge {
  label: string;
  tone?: Tone;
  variant?: BadgeOptions["variant"];
  /** Makes the badge a link (the app's own address, used as given). */
  href?: string;
}

export interface BoardCard extends WorkOrder {
  /** Id of the column the card is in. Order within a column is the order of the `cards` array. */
  column: string;
  /** Short words drawn in the card's footer, joined with " · " (e.g. ["api", "p1"]). */
  tags?: string[];
  /** 0–1 progress, shown as a meter. */
  progress?: number;
  /** Makes the card's title a link (the app's own address, used as given). Clicking it opens; it never starts a drag. */
  href?: string;
  /** Badges under the title. */
  badges?: BoardBadge[];
  /**
   * What the card shows (and its accessible name reads) in place of `id`: "WO-1093" for an internal
   * `todo:keen-brook:skr.md`. `id` stays the key, and what `onSelect`, `onMove` and `onAction` report. Default: the id.
   */
  reference?: string;
  /**
   * Small secondary buttons at the foot of the card ("Retry", "Open"). A press reports `onAction(cardId, actionId)`
   * and neither selects, drags nor moves the card. Never a primary action: a board is a list of many.
   */
  actions?: BoardAction[];
}

/** A button on a card. `id` is what `onAction` reports; `label` is what it says. */
export interface BoardAction {
  id: string;
  label: string;
}

export interface BoardProps {
  columns: BoardColumn[];
  cards: BoardCard[];
  /** Id of the card drawn as selected (the one `onSelect` last reported, if the app keeps it). */
  selected?: string;
  /** Cards can be dragged and keyboard-moved. Set by the shell when `onMove` is passed; without it the board is a live read-out. */
  movable?: boolean;
  /**
   * Accessible name for the board. The board takes the width it is given and scrolls sideways inside itself when
   * its columns do not fit, so it never widens a pane; in a flex row, give it room (`flex-1`).
   */
  label: string;
  class?: string;
}

function boardCard(card: BoardCard, column: BoardColumn, selected: boolean, movable: boolean): VNode {
  const meta = STATUS_META[card.status];
  const tone = TONE_TEXT[meta.tone === "neutral" ? "info" : meta.tone];
  // Only exceptions are spelled out; the column already says where a healthy card is.
  const exception = card.status === "blocked" || card.status === "failed";
  const pct = card.progress === undefined ? undefined : Math.round(Math.min(1, Math.max(0, card.progress)) * 100);
  const badges = card.badges ?? [];
  const actions = card.actions ?? [];
  const reference = card.reference ?? card.id;
  return h(
    "li",
    {
      key: card.id,
      "data-card": card.id,
      draggable: movable ? "true" : undefined,
      tabindex: 0,
      "aria-label": `${reference}: ${card.title}. ${meta.label}${pct !== undefined ? `, ${pct}% complete` : ""}, in ${column.label}.${badges.length ? ` ${badges.map((b) => b.label).join(", ")}.` : ""}`,
      "aria-keyshortcuts": movable ? "Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown" : undefined,
      "aria-current": selected ? "true" : undefined,
      class: cn(
        "relative flex animate-enter flex-col gap-1.5 rounded-sm border bg-surface px-3 pt-2.5 pb-3 outline-none transition-[border-color,box-shadow,opacity] duration-150",
        "hover:border-ink-3 focus-visible:focus-ring data-dragging:opacity-35",
        movable ? "cursor-grab select-none [-webkit-touch-callout:none] active:cursor-grabbing" : "cursor-default",
        // insertion marker while a card is dragged over this one
        "data-before:before:absolute data-before:before:inset-x-0 data-before:before:-top-[5px] data-before:before:h-0.5 data-before:before:bg-ink",
        selected ? "border-ink shadow-plate hover:border-ink" : "border-line",
      ),
    },
    h(
      "div",
      { class: "flex items-center gap-1.5 text-[11px] leading-4" },
      h(
        "svg",
        {
          viewBox: "0 0 12 12",
          "aria-hidden": "true",
          class: cn("size-2.5 shrink-0", card.status === "idle" ? "text-ink-3" : tone),
        },
        statusGlyph(card.status),
      ),
      h("span", { "data-part": "id", class: "num text-ink-3" }, reference),
      exception && h("span", { key: "ex", class: cn("label text-[10px]", tone) }, meta.label),
      card.age && h("span", { key: "age", class: "num ml-auto text-ink-3" }, card.age),
    ),
    h(
      "div",
      {
        "data-part": "title",
        class: cn(
          "text-[13px] leading-[1.4] font-medium text-pretty",
          card.status === "done" ? "text-ink-2" : "text-ink",
        ),
      },
      card.href !== undefined
        ? h(
            "a",
            {
              key: "link",
              "data-part": "link",
              href: card.href,
              // the card is what drags; a link of its own would drag its address instead
              draggable: "false",
              class: cn(LINK_CLASS, "text-inherit"),
            },
            card.title,
          )
        : card.title,
    ),
    badges.length > 0 &&
      h(
        "div",
        { key: "badges", "data-part": "badges", class: "flex flex-wrap gap-1" },
        badges.map((b, i) =>
          h(
            b.href !== undefined ? "a" : "span",
            {
              key: `${i}:${b.label}`,
              href: b.href,
              draggable: b.href !== undefined ? "false" : undefined,
              class: cn(
                badgeClass({ tone: b.tone, variant: b.variant }),
                b.href !== undefined && "outline-none hover:underline focus-visible:focus-ring",
              ),
            },
            h("span", { class: badgeTextClass(b.variant) }, b.label),
          ),
        ),
      ),
    // `tags.length` alone would render a stray "0" for an empty list
    (!!card.assignee || (card.tags?.length ?? 0) > 0) &&
      h(
        "div",
        { key: "foot", class: "mt-0.5 flex items-center gap-1.5 text-[11px] leading-4 text-ink-3" },
        card.assignee && identityPlate({ name: card.assignee, size: "sm", class: "border-ink-3 text-ink-2" }),
        card.assignee && h("span", { class: "num min-w-0 truncate text-ink-2" }, card.assignee),
        card.tags &&
          card.tags.length > 0 &&
          h("span", { key: "tags", class: cn("shrink-0", card.assignee && "ml-auto") }, card.tags.join(" · ")),
      ),
    actions.length > 0 &&
      h(
        "div",
        { key: "actions", "data-part": "actions", class: "mt-0.5 flex flex-wrap gap-1.5" },
        actions.map((a) =>
          h(
            "button",
            {
              key: a.id,
              type: "button",
              "data-action": a.id,
              // the card is what drags; a press on its button never lifts it
              draggable: "false",
              class: buttonClass({ variant: "secondary", size: "sm", class: "h-6 px-2 text-[11px]" }),
            },
            a.label,
          ),
        ),
      ),
    pct !== undefined &&
      h(
        "div",
        { key: "progress", "aria-hidden": "true", class: "absolute inset-x-0 bottom-0 h-[3px] bg-line" },
        h("div", {
          class: cn("h-full bg-current transition-[width] duration-500 ease-settle", tone),
          style: { width: `${pct}%` },
        }),
      ),
  );
}

/**
 * A kanban board. Each column shows its count against its WIP limit as a row of pips; a column over its limit
 * gets a hatched warn bar, so the bottleneck is visible before you read a number.
 */
export function board({ columns, cards, selected, movable = false, label, class: className }: BoardProps): VNode {
  return h(
    "div",
    {
      role: "group",
      "aria-label": label,
      "data-board": "",
      // a stop for the keyboard, so a board whose columns do not fit can be scrolled without a pointer
      tabindex: 0,
      // `@container`: the board's width is what it is given, never what its columns want, so a pane never grows
      class: cn(
        "@container relative flex gap-3 overflow-x-auto rounded-xs pb-1 outline-none focus-visible:focus-ring",
        className,
      ),
    },
    columns.map((col) => {
      const mine = cards.filter((c) => c.column === col.id);
      const over = col.limit !== undefined && mine.length > col.limit;
      // a group, not a <section>: a named section is a landmark, and every board on a page would add one per column
      return h(
        "div",
        {
          key: col.id,
          role: "group",
          "data-column": col.id,
          "data-label": col.label,
          "aria-label": `${col.label}, ${mine.length} cards`,
          class: "group/col flex min-w-40 flex-1 @2xl:min-w-52 basis-0 flex-col gap-2",
        },
        h(
          "div",
          { "data-part": "column-header", class: "flex items-center gap-2 px-0.5" },
          h("div", { "data-part": "column-title", class: cn("label", over ? "text-warn" : "text-ink") }, col.label),
          col.limit !== undefined &&
            h(
              "span",
              { key: "pips", "aria-hidden": "true", class: "flex gap-0.5" },
              Array.from({ length: Math.max(col.limit, mine.length) }, (_, i) =>
                h("span", {
                  class: cn(
                    "size-1.5",
                    i < mine.length ? (i >= col.limit! ? "bg-warn" : "bg-ink") : "border border-ink-3",
                  ),
                }),
              ),
            ),
          h(
            "span",
            { class: cn("num ml-auto text-xs", over ? "text-warn" : "text-ink-3") },
            col.limit !== undefined ? `${mine.length} / ${col.limit}` : String(mine.length),
          ),
        ),
        h(
          "div",
          {
            class: cn(
              "relative flex min-h-28 flex-1 flex-col rounded-sm bg-sunk outline-1 outline-transparent transition-[outline-color] duration-100 group-data-drop/col:outline-dashed group-data-drop/col:outline-ink",
            ),
          },
          // over the limit: a hatched warn bar across the top of the lane, clear of the cards
          over &&
            h("div", {
              key: "over",
              "aria-hidden": "true",
              class: cn("tx-hatch-dense h-1.5 rounded-t-sm", TONE_TEXT.warn),
            }),
          h(
            "ul",
            { class: "relative flex flex-1 flex-col gap-1.5 p-1.5" },
            mine.map((c) => boardCard(c, col, c.id === selected, movable)),
            mine.length === 0 &&
              h(
                "li",
                {
                  key: "empty",
                  "aria-hidden": "true",
                  class: "tx-dots label flex flex-1 items-center justify-center rounded-xs text-ink-3",
                },
                h("span", { class: "bg-sunk px-1.5" }, "Empty"),
              ),
          ),
        ),
      );
    }),
    h("div", { "data-live": "", "aria-live": "polite", class: "sr-only" }),
  );
}

/** Pure state update: move a card to a column, before another card or (by default) at the end of that column. */
export function moveCard<T extends BoardCard>(cards: T[], id: string, column: string, beforeId?: string): T[] {
  const card = cards.find((c) => c.id === id);
  if (!card || beforeId === id) return cards;
  const rest = cards.filter((c) => c.id !== id);
  const moved = { ...card, column };
  const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1;
  if (at >= 0) rest.splice(at, 0, moved);
  else rest.push(moved);
  return rest;
}

/**
 * Where a keyboard move takes a card: Shift+←/→ to the neighbouring column (at the end), Shift+↑/↓ one place
 * within its column. `columns` are in reading order. Returns null when the key does nothing from there.
 */
export function keyboardMove(
  key: string,
  columns: { id: string; cards: string[] }[],
  id: string,
): { column: string; beforeId?: string } | null {
  const c = columns.findIndex((col) => col.cards.includes(id));
  if (c < 0) return null;
  const cards = columns[c].cards;
  const i = cards.indexOf(id);
  if (key === "ArrowLeft") return c > 0 ? { column: columns[c - 1].id } : null;
  if (key === "ArrowRight") return c < columns.length - 1 ? { column: columns[c + 1].id } : null;
  if (key === "ArrowUp") return i > 0 ? { column: columns[c].id, beforeId: cards[i - 1] } : null;
  if (key === "ArrowDown") return i < cards.length - 1 ? { column: columns[c].id, beforeId: cards[i + 2] } : null;
  return null;
}

/**
 * Which card a drop at height `y` lands before: the first card whose middle is below the pointer, not counting
 * the card being dragged. Undefined means the end of the column.
 */
export function dropBefore(
  cards: { id: string; top: number; height: number }[],
  y: number,
  dragId?: string | null,
): string | undefined {
  return cards.find((c) => c.id !== dragId && y < c.top + c.height / 2)?.id;
}

/** How long, in milliseconds, a finger rests on a card before it lifts for a drag. */
const TOUCH_HOLD_MS = 320;

/** What, inside a card, takes a press itself. */
const OWN_PRESS = "a[href], button, input, select, textarea, summary, label, [tabindex]";
/** What, inside a card, is only ever pressed: a drag or a touch-hold that starts on one never lifts the card. */
const PRESS_ONLY = "button, input, select, textarea";
/** The type a card's drag carries, so the board answers its own drags and not a link or a file dragged over it. */
const CARD_TYPE = "application/x-kitbash-card";

export interface BoardHandlers {
  /** A card was dropped or keyboard-moved. Apply it with `moveCard` (or your own store) and re-render. */
  onMove?: (id: string, column: string, beforeId?: string) => void;
  /** A card was clicked or activated with Enter/Space. */
  onSelect?: (id: string) => void;
  /** One of a card's `actions` was pressed (click, Enter or Space): the card's id and the action's id. */
  onAction?: (cardId: string, actionId: string) => void;
}

/**
 * Make a rendered board interactive. Mouse: drag a card to any column or between cards.
 * Touch: press and hold a card, then drag; a short swipe still scrolls the board.
 * Keyboard: focus a card, then Shift+←/→ moves it across columns and Shift+↑/↓ reorders it; moves are announced.
 * Keyboard focus stays on a card wherever the app moves it; when the card leaves, focus goes to the next card in its
 * column (else the one before, else the first card of the nearest column, else the board), never to the page.
 * Call once on the element that contains the board; returns a cleanup function.
 */
export function attachBoard(root: HTMLElement, on: BoardHandlers): () => void {
  let dragId: string | null = null;
  const all = (sel: string) => [...root.querySelectorAll<HTMLElement>(sel)];
  const cardOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-card]") : null);
  const colOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>("[data-column]") : null);
  const cardEl = (id: string) => root.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  /** The board as it stands: each column's id and the ids of its cards, in reading order. */
  const layout = () =>
    all("[data-column]").map((c) => ({
      id: c.dataset.column!,
      cards: [...c.querySelectorAll<HTMLElement>("[data-card]")].map((s) => s.dataset.card!),
    }));
  const clear = () => {
    all("[data-drop]").forEach((e) => e.removeAttribute("data-drop"));
    all("[data-before]").forEach((e) => e.removeAttribute("data-before"));
  };
  /** What a card is called where the reader sees it: its `reference`, else its id. */
  const nameOf = (id: string) =>
    root.querySelector(`[data-card="${CSS.escape(id)}"] [data-part="id"]`)?.textContent || id;
  const announce = (name: string, col: HTMLElement) => {
    const live = root.querySelector("[data-live]");
    if (live) live.textContent = `${name} moved to ${col.dataset.label}.`;
  };
  // Where the last press began. A drag reports only the card, so this is how a drag from a button is told apart.
  let pressed: Element | null = null;
  const pointerdown = (e: Event) => {
    pressed = e.target instanceof Element ? e.target : null;
  };
  const pressOnly = (t: EventTarget | null, card: HTMLElement) => {
    const el = t instanceof Element ? t.closest(PRESS_ONLY) : null;
    return !!el && el !== card && card.contains(el);
  };
  /** Whether a drag is one of this board's cards: a link, a file or text dragged over it never is. */
  const ours = (e: DragEvent) => !!dragId && Array.from(e.dataTransfer?.types ?? []).includes(CARD_TYPE);

  // The card a mouse drag lifted. Its `dragend` fires on it even when the app's re-render has taken it out of the
  // board, from where it never reaches `root`: so it is listened for there too.
  let lifted: HTMLElement | null = null;
  const dragstart = (e: DragEvent) => {
    const card = cardOf(e.target);
    if (!card || !e.dataTransfer) return;
    if (pressOnly(pressed, card)) {
      e.preventDefault();
      return;
    }
    dragend();
    const id = (dragId = card.dataset.card!);
    lifted = card;
    card.addEventListener("dragend", dragend, { once: true });
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData(CARD_TYPE, id);
    e.dataTransfer.setData("text/plain", id);
    // after the browser has taken its drag image; skipped if the drag is already over by then
    requestAnimationFrame(() => dragId === id && card.setAttribute("data-dragging", ""));
  };
  /** Mark the column under the pointer and the card the drop would land before. */
  const hover = (col: HTMLElement, y: number) => {
    clear();
    col.setAttribute("data-drop", "");
    const cards = [...col.querySelectorAll<HTMLElement>("[data-card]")];
    const before = dropBefore(
      cards.map((c) => {
        const r = c.getBoundingClientRect();
        return { id: c.dataset.card!, top: r.top, height: r.height };
      }),
      y,
      dragId,
    );
    cards.find((c) => c.dataset.card === before)?.setAttribute("data-before", "");
  };
  const commit = (col: HTMLElement) => {
    if (!dragId) return;
    const name = nameOf(dragId);
    on.onMove?.(dragId, col.dataset.column!, col.querySelector<HTMLElement>("[data-before]")?.dataset.card);
    announce(name, col);
  };
  const dragover = (e: DragEvent) => {
    const col = colOf(e.target);
    if (!col || !ours(e)) return;
    e.preventDefault();
    hover(col, e.clientY);
  };
  const drop = (e: DragEvent) => {
    const col = colOf(e.target);
    if (!col || !ours(e)) return;
    e.preventDefault();
    commit(col);
    // Finish here too: the app's re-render on `onMove` may take the card out before its `dragend` comes.
    dragend();
  };
  /** The one way a drag ends, whether dropped, cancelled or interrupted. Safe to call twice. */
  function dragend() {
    lifted?.removeEventListener("dragend", dragend);
    lifted?.removeAttribute("data-dragging");
    lifted = null;
    clear();
    all("[data-dragging]").forEach((e) => e.removeAttribute("data-dragging"));
    dragId = null;
  }

  // Touch has no native drag-and-drop. Press and hold lifts the card; moving first means the reader is scrolling.
  let hold: ReturnType<typeof setTimeout> | undefined;
  let ghost: HTMLElement | null = null;
  let start = { x: 0, y: 0 };
  let grab = { x: 0, y: 0 };
  let touchCol: HTMLElement | null = null;
  let swallowClick = false;
  // Touch events keep firing on the element first touched, even if a re-render detaches it, so listen there.
  let touched: EventTarget | null = null;
  const touchReset = () => {
    touched?.removeEventListener("touchmove", touchmove as EventListener);
    touched?.removeEventListener("touchend", touchend as EventListener);
    touched?.removeEventListener("touchcancel", touchReset);
    touched = null;
    clearTimeout(hold);
    hold = undefined;
    ghost?.remove();
    ghost = null;
    touchCol = null;
    dragend();
  };
  const touchstart = (e: TouchEvent) => {
    const card = cardOf(e.target);
    touchReset();
    if (!card?.draggable || e.touches.length !== 1 || pressOnly(e.target, card)) return;
    const t = e.touches[0];
    start = { x: t.clientX, y: t.clientY };
    touched = e.target;
    touched?.addEventListener("touchmove", touchmove as EventListener, { passive: false });
    touched?.addEventListener("touchend", touchend as EventListener);
    touched?.addEventListener("touchcancel", touchReset);
    hold = setTimeout(() => {
      hold = undefined;
      if (!card.isConnected) return;
      const r = card.getBoundingClientRect();
      dragId = card.dataset.card!;
      grab = { x: start.x - r.left, y: start.y - r.top };
      ghost = card.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-card");
      ghost.setAttribute("aria-hidden", "true");
      Object.assign(ghost.style, {
        position: "fixed",
        left: "0",
        top: "0",
        width: `${r.width}px`,
        margin: "0",
        zIndex: "60",
        pointerEvents: "none",
        transform: `translate(${r.left}px, ${r.top}px) rotate(1.5deg)`,
      });
      document.body.append(ghost);
      card.setAttribute("data-dragging", "");
      navigator.vibrate?.(10);
    }, TOUCH_HOLD_MS);
  };
  function touchmove(e: TouchEvent) {
    const t = e.touches[0];
    if (hold && Math.hypot(t.clientX - start.x, t.clientY - start.y) > 8) touchReset();
    if (!ghost || !dragId) return;
    e.preventDefault(); // the card is lifted: stop the page scrolling under it
    ghost.style.transform = `translate(${t.clientX - grab.x}px, ${t.clientY - grab.y}px) rotate(1.5deg)`;
    const scroller = root.querySelector<HTMLElement>("[data-board]");
    if (scroller) {
      const r = scroller.getBoundingClientRect();
      if (t.clientX > r.right - 36) scroller.scrollLeft += 14;
      else if (t.clientX < r.left + 36) scroller.scrollLeft -= 14;
    }
    touchCol = colOf(document.elementFromPoint(t.clientX, t.clientY));
    if (touchCol && root.contains(touchCol)) hover(touchCol, t.clientY);
    else {
      touchCol = null;
      clear();
    }
  }
  function touchend(e: TouchEvent) {
    if (ghost && dragId) {
      e.preventDefault(); // no synthetic click after a drag
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 400);
      if (touchCol) commit(touchCol);
    }
    touchReset();
  }
  const contextmenu = (e: Event) => {
    if (hold || ghost) e.preventDefault();
  };

  // a link or a control on a card does its own thing: it neither selects the card nor moves it
  const own = (t: EventTarget | null, card: HTMLElement) => {
    const el = t instanceof Element ? t.closest(OWN_PRESS) : null;
    return !!el && el !== card && card.contains(el);
  };
  const click = (e: MouseEvent) => {
    const card = cardOf(e.target);
    if (!card || swallowClick) return;
    // a card's action: Enter and Space on a native button arrive here as a click too
    const action = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-action]") : null;
    if (action && card.contains(action)) on.onAction?.(card.dataset.card!, action.dataset.action!);
    else if (!own(e.target, card)) on.onSelect?.(card.dataset.card!);
  };
  const keydown = (e: KeyboardEvent) => {
    const card = cardOf(e.target);
    const col = colOf(card);
    if (!card || !col || own(e.target, card)) return;
    const id = card.dataset.card!;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      on.onSelect?.(id);
      return;
    }
    if (!e.shiftKey || !card.draggable) return;
    const cols = all("[data-column]");
    const to = keyboardMove(e.key, layout(), id);
    const target = to && cols.find((c) => c.dataset.column === to.column);
    if (!to || !target) return;
    const before = to.beforeId;
    const name = nameOf(id);
    e.preventDefault();
    on.onMove?.(id, target.dataset.column!, before);
    announce(name, target);
    // Focus follows the card through the app's re-render (`keepFocus` below); once drawn, bring it into view, as the
    // reader moved it there.
    requestAnimationFrame(() => {
      const moved = cardEl(id);
      if (moved?.contains(document.activeElement)) moved.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
  };
  /** Where focus goes when the card that had it is gone: see `attachBoard`. `was` is the board while it had it. */
  const instead = (id: string, was: { id: string; cards: string[] }[]) => {
    const same = cardEl(id);
    if (same) return same;
    const now = layout();
    const c = was.findIndex((col) => col.cards.includes(id));
    const col = was[c];
    const there = now.findIndex((k) => k.id === col?.id);
    if (col && there >= 0) {
      const i = col.cards.indexOf(id);
      const here = new Set(now[there].cards);
      const near =
        col.cards.slice(i + 1).find((k) => here.has(k)) ??
        col.cards
          .slice(0, i)
          .reverse()
          .find((k) => here.has(k)) ??
        // cards all new: the one now in its place
        now[there].cards[Math.min(i, now[there].cards.length - 1)];
      if (near) return cardEl(near);
    }
    // the first card of the nearest column that has one, the next column first when two are as near
    const from = there >= 0 ? there : Math.max(0, c);
    const nearest = now
      .map((k, j) => ({ k, d: Math.abs(j - from) + (j < from ? 0.5 : 0) }))
      .filter(({ k }) => k.cards.length > 0)
      .sort((x, y) => x.d - y.d)[0];
    return (nearest && cardEl(nearest.k.cards[0])) ?? root.querySelector<HTMLElement>("[data-board]");
  };
  const unkeep = keepFocus(root, { attr: "data-card", where: layout, next: instead });

  root.addEventListener("pointerdown", pointerdown);
  root.addEventListener("mousedown", pointerdown);
  root.addEventListener("dragstart", dragstart);
  root.addEventListener("dragover", dragover);
  root.addEventListener("drop", drop);
  root.addEventListener("dragend", dragend);
  root.addEventListener("click", click);
  root.addEventListener("keydown", keydown);
  root.addEventListener("touchstart", touchstart, { passive: true });
  root.addEventListener("contextmenu", contextmenu);
  return () => {
    unkeep();
    touchReset();
    root.removeEventListener("touchstart", touchstart);
    root.removeEventListener("contextmenu", contextmenu);
    root.removeEventListener("pointerdown", pointerdown);
    root.removeEventListener("mousedown", pointerdown);
    root.removeEventListener("dragstart", dragstart);
    root.removeEventListener("dragover", dragover);
    root.removeEventListener("drop", drop);
    root.removeEventListener("dragend", dragend);
    root.removeEventListener("click", click);
    root.removeEventListener("keydown", keydown);
  };
}
