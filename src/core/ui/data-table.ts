import { cn } from "../cn";
import type { Status } from "../status";
import { h, type VNode } from "../vnode";
import { statusLamp } from "./status-lamp";

export interface TableColumn {
  id: string;
  label: string;
  /** Right-aligned and set in the tabular mono face. */
  numeric?: boolean;
  /** Renders a button in the header; the shell reports clicks through `onSort`. */
  sortable?: boolean;
  /** Tailwind width class for the column, e.g. "w-24". */
  width?: string;
}

/** A cell is its text, or text with a status (drawn as a lamp), or a number to sort by behind formatted text. */
export type TableCell = string | { text: string; status?: Status; sortValue?: number };

export interface TableRow {
  id: string;
  cells: Record<string, TableCell>;
}

export interface TableSort {
  column: string;
  direction: "asc" | "desc";
}

export interface DataTableProps {
  columns: TableColumn[];
  rows: TableRow[];
  sort?: TableSort;
  /** Id of the row drawn as selected (`aria-current`). */
  selected?: string;
  /** Makes rows pressable. Set by the shell when `onSelect` is passed. */
  selectable?: boolean;
  /** Accessible caption. */
  label: string;
  /** Shown when there are no rows. */
  empty?: string;
  class?: string;
}

export interface DataTableHandlers {
  /** A sortable header was pressed: the column's id. Apply it with `nextSort` and `sortRows`. */
  onSort?: (column: string) => void;
  /** A row was chosen: its id. Passing it makes rows pressable. */
  onSelect?: (id: string) => void;
}

const text = (c: TableCell | undefined) => (c === undefined ? "" : typeof c === "string" ? c : c.text);

/** A dense table for runs, orders and agents. Rows are already formatted; sorting is reported, not performed. */
export function dataTable({
  columns,
  rows,
  sort,
  selected,
  selectable,
  label,
  empty = "Nothing here yet",
  class: className,
}: DataTableProps): VNode {
  return h(
    "div",
    { class: cn("relative overflow-x-auto", className) },
    h(
      "table",
      { class: "w-full border-collapse text-left text-sm" },
      h("caption", { class: "sr-only" }, label),
      h(
        "thead",
        null,
        h(
          "tr",
          { class: "border-b border-edge" },
          columns.map((c) => {
            const dir = sort?.column === c.id ? sort.direction : undefined;
            const arrow = h(
              "svg",
              {
                viewBox: "0 0 8 8",
                "aria-hidden": "true",
                class: cn("size-2 shrink-0", dir ? "text-ink" : "text-ink-3 opacity-50"),
              },
              h("path", { d: dir === "desc" ? "M0 1.5h8L4 7.5Z" : "M0 6.5h8L4 0.5Z", fill: "currentColor" }),
            );
            return h(
              "th",
              {
                key: c.id,
                scope: "col",
                "aria-sort": dir ? (dir === "asc" ? "ascending" : "descending") : undefined,
                class: cn(
                  "label px-3 py-2 font-semibold whitespace-nowrap text-ink-2",
                  c.numeric && "text-right",
                  c.width,
                ),
              },
              c.sortable
                ? h(
                    "button",
                    {
                      type: "button",
                      "data-sort": c.id,
                      class: cn(
                        "label inline-flex items-center gap-1.5 outline-none hover:text-ink focus-visible:focus-ring",
                        dir && "text-ink",
                        c.numeric && "flex-row-reverse",
                      ),
                    },
                    c.label,
                    arrow,
                  )
                : c.label,
            );
          }),
        ),
      ),
      h(
        "tbody",
        null,
        rows.map((r) =>
          h(
            "tr",
            {
              key: r.id,
              "data-id": r.id,
              "aria-current": r.id === selected ? "true" : undefined,
              class: cn(
                "border-b border-line last:border-b-0",
                selectable && "cursor-default hover:bg-sunk",
                r.id === selected && "bg-sunk shadow-[inset_2px_0_0_var(--color-ink)]",
              ),
            },
            columns.map((c, i) => {
              const cell = r.cells[c.id];
              const status = typeof cell === "object" ? cell.status : undefined;
              const content = status ? statusLamp({ status, label: text(cell), size: "sm" }) : text(cell);
              // The first cell holds a real button, so a row can be chosen from the keyboard without inventing roles.
              return h(
                "td",
                { key: c.id, class: cn("px-3 py-2 align-middle text-ink", c.numeric && "num text-right text-[13px]") },
                selectable && i === 0
                  ? h(
                      "button",
                      {
                        type: "button",
                        "data-select": r.id,
                        class: "cursor-default rounded-xs text-left outline-none focus-visible:focus-ring",
                      },
                      content,
                    )
                  : content,
              );
            }),
          ),
        ),
        rows.length === 0 &&
          h(
            "tr",
            { key: "empty" },
            h(
              "td",
              { colspan: columns.length, class: "tx-dots px-3 py-8 text-center text-ink-3" },
              h("span", { class: "label bg-surface px-1.5" }, empty),
            ),
          ),
      ),
    ),
  );
}

/** Pure helper: the rows in sorted order. Numbers inside text sort numerically; `sortValue` wins when given. */
export function sortRows(rows: TableRow[], sort: TableSort | undefined): TableRow[] {
  if (!sort) return rows;
  const key = (r: TableRow) => {
    const c = r.cells[sort.column];
    return typeof c === "object" && c.sortValue !== undefined ? c.sortValue : text(c);
  };
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = key(a),
      y = key(b);
    return (
      sign *
      (typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), undefined, { numeric: true }))
    );
  });
}

/** Pure helper: the sort you get by pressing a column header (same column flips direction). */
export function nextSort(sort: TableSort | undefined, column: string): TableSort {
  return { column, direction: sort?.column === column && sort.direction === "asc" ? "desc" : "asc" };
}

/** Read what a click inside a rendered `dataTable` meant: a header sort, a row choice, or nothing. */
export function tableIntent(target: EventTarget | null): { sort: string } | { select: string } | undefined {
  if (!(target instanceof Element)) return undefined;
  const sort = target.closest<HTMLElement>("[data-sort]")?.dataset.sort;
  if (sort) return { sort };
  const select = target.closest<HTMLElement>("tbody [data-id]")?.dataset.id;
  return select ? { select } : undefined;
}

const ROW = "tbody [data-select]";

/**
 * Make a rendered `dataTable` answer: a press on a sortable header calls `onSort`, a press on a row `onSelect`, read
 * from `on` at the time, so attach once. Keeps keyboard focus in the table as rows come and go: when the row that has
 * focus leaves, focus goes to the row now in its place (the next one, else the one before), else to a sort button, else
 * to the table, never to the page; when rows re-sort, it stays on its own row. Focus the reader sends away stays away.
 * Call on the element that contains the table; returns a cleanup function.
 */
export function attachDataTable(root: HTMLElement, on: DataTableHandlers): () => void {
  const click = (e: MouseEvent) => {
    const intent = tableIntent(e.target);
    if (intent && "sort" in intent) on.onSort?.(intent.sort);
    else if (intent) on.onSelect?.(intent.select);
  };
  const buttons = () => [...root.querySelectorAll<HTMLElement>(ROW)];
  const idOf = (el: Element) => el.getAttribute("data-select")!;
  // The row button that has focus, and the ids of the rows in order while it had it, to find its place should it leave
  let held: { el: HTMLElement; id: string; ids: string[] } | null = null;
  // the table itself, made focusable to hold focus when no row and no sort button is left
  let lent: HTMLElement | null = null;
  let live = true;
  const fell = () => !document.activeElement || document.activeElement === document.body;
  /** Whether focus cannot stay on the held button: it left the table, was moved (which drops focus), or is no row. */
  const gone = (el: HTMLElement, changes: MutationRecord[]) =>
    !root.contains(el) ||
    !el.matches(ROW) ||
    changes.some((c) => [...c.removedNodes].some((n) => n === el || n.contains(el)));
  const recover = () => {
    if (!live || !held) return;
    const { id, ids } = held;
    const all = buttons();
    const by = (want: string) => all.find((b) => idOf(b) === want);
    const at = ids.indexOf(id);
    const next =
      by(id) ??
      ids
        .slice(at + 1)
        .map(by)
        .find(Boolean) ??
      ids.slice(0, Math.max(0, at)).reverse().map(by).find(Boolean) ??
      all[Math.min(Math.max(0, at), all.length - 1)] ??
      root.querySelector<HTMLElement>("[data-sort]");
    if (next) {
      next.focus({ preventScroll: true });
      // It could not take focus (the app hid the table in the same update): focus is the page's now, and a row that
      // arrives later must not pull it back.
      if (document.activeElement !== next) held = null;
      return;
    }
    const table = root.querySelector("table");
    if (!table) return;
    if (!table.hasAttribute("tabindex")) {
      table.setAttribute("tabindex", "-1");
      lent = table;
    }
    held = null;
    table.focus({ preventScroll: true });
  };
  const follow = (changes: MutationRecord[]) => {
    if (!held) return;
    if (fell()) {
      if (gone(held.el, changes)) recover();
    } else if (document.activeElement !== held.el)
      held = null; // focus is somewhere else, on purpose
    // still on it: its place is where it is now
    else if (held.el.matches(ROW)) held = { el: held.el, id: idOf(held.el), ids: buttons().map(idOf) };
  };
  const watch = typeof MutationObserver === "undefined" ? null : new MutationObserver(follow);
  watch?.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-select"] });
  const focusin = (e: FocusEvent) => {
    const t = e.target;
    held = t instanceof HTMLElement && t.matches(ROW) ? { el: t, id: idOf(t), ids: buttons().map(idOf) } : null;
  };
  const focusout = (e: FocusEvent) => {
    if (e.relatedTarget) return void (held = null);
    // Focus went nowhere: the reader or the app sent it away (`blur()`), or a renderer removed or moved the row (which
    // Chromium reports as a blur while the button is still in place). Judged once the change is done, before anything
    // else runs: what the renderer did is waiting in the observer's queue.
    const was = held;
    queueMicrotask(() => {
      if (!live || !was || held !== was || document.activeElement === was.el) return; // (the window lost focus)
      if (!fell()) return void (held = null); // to a frame
      const changes = watch?.takeRecords() ?? [];
      if (gone(was.el, changes)) recover();
      else held = null;
    });
  };
  root.addEventListener("click", click);
  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  return () => {
    watch?.disconnect();
    root.removeEventListener("click", click);
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
    live = false;
    lent?.removeAttribute("tabindex");
  };
}
