import { cn } from "../cn";
import { type Status } from "../status";
import { badgeClass, badgeTextClass } from "./badge";
import { keepFocus } from "./keep-focus";
import { statusLamp } from "./status-lamp";
import { h, type VNode } from "../vnode";

export interface WorkOrder {
  /** Short reference, e.g. "WO-1042" or "#381". */
  id: string;
  title: string;
  status: Status;
  /** The station it is at, e.g. "Review". */
  stage?: string;
  /** Preformatted age or duration, e.g. "4m 12s". */
  age?: string;
  /** Who holds it. */
  assignee?: string;
}

export interface WorkOrderListProps {
  items: WorkOrder[];
  /** Rows become buttons carrying `data-id`; the shell reports presses through its `onSelect`. */
  selectable?: boolean;
  /** Id of the order drawn as selected (`aria-pressed` on a selectable list). */
  selected?: string;
  class?: string;
}

export interface WorkOrderListHandlers {
  /** An order was pressed: its id. Passing it makes rows pressable. */
  onSelect?: (id: string) => void;
}

/** The queue: units of work (tickets, PRs, tasks) and where each one is. */
export function workOrderList({ items, selectable, selected, class: className }: WorkOrderListProps): VNode {
  return h(
    "ul",
    { class: cn("divide-y divide-line", className) },
    items.map((item) => {
      const isSelected = item.id === selected;
      return h(
        "li",
        { key: item.id, class: "animate-enter" },
        h(
          selectable ? "button" : "div",
          {
            type: selectable ? "button" : undefined,
            "data-id": selectable ? item.id : undefined,
            "aria-pressed": selectable ? String(isSelected) : undefined,
            class: cn(
              "group relative flex w-full items-center gap-3 px-3.5 py-2 text-left outline-none",
              selectable && "cursor-default hover:bg-paper focus-visible:focus-ring",
              isSelected && "bg-paper",
            ),
          },
          // A marker slides in from the edge: "you are pointing at this one".
          h("span", {
            "aria-hidden": "true",
            class: cn(
              "absolute inset-y-0 left-0 w-0.5 origin-left bg-ink transition-transform duration-150 ease-snap",
              isSelected ? "scale-x-100" : "scale-x-0",
              selectable && "group-hover:scale-x-100",
            ),
          }),
          h("span", { "data-part": "id", class: "num w-16 shrink-0 text-xs text-ink-3" }, item.id),
          h("span", { "data-part": "title", class: "min-w-0 flex-1 truncate text-sm text-ink" }, item.title),
          item.assignee && h("span", { class: "num hidden shrink-0 text-xs text-ink-3 sm:inline" }, item.assignee),
          item.stage &&
            h(
              "span",
              { class: badgeClass({ class: "hidden shrink-0 sm:inline-flex" }) },
              h("span", { class: badgeTextClass() }, item.stage),
            ),
          statusLamp({ status: item.status, class: "w-20 shrink-0" }),
          item.age &&
            h("span", { "data-part": "age", class: "num w-14 shrink-0 text-right text-xs text-ink-2" }, item.age),
        ),
      );
    }),
  );
}

/**
 * Make a rendered selectable `workOrderList` answer: a press on a row calls `onSelect`, read from `on` at the time, so
 * attach once. Keeps keyboard focus in the list as rows come and go: on its own row when rows move, and when that row
 * leaves, on the row now in its place (the next one, else the one before), else on the list, never on the page. Focus
 * the reader sends away stays away. Call on the element that contains the list; returns a cleanup function.
 */
export function attachWorkOrderList(root: HTMLElement, on: WorkOrderListHandlers): () => void {
  const rows = () => [...root.querySelectorAll<HTMLElement>("[data-id]")];
  const click = (e: MouseEvent) => {
    const row = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-id]") : null;
    if (row && root.contains(row)) on.onSelect?.(row.dataset.id!);
  };
  const unkeep = keepFocus(root, {
    attr: "data-id",
    where: () => rows().map((r) => r.dataset.id!),
    next: (id, ids) => {
      const all = rows();
      const by = (want: string) => all.find((r) => r.dataset.id === want);
      const at = ids.indexOf(id);
      return (
        by(id) ??
        ids
          .slice(at + 1)
          .map(by)
          .find(Boolean) ??
        ids.slice(0, Math.max(0, at)).reverse().map(by).find(Boolean) ??
        all[Math.min(Math.max(0, at), all.length - 1)] ??
        root.querySelector<HTMLElement>("ul")
      );
    },
  });
  root.addEventListener("click", click);
  return () => {
    unkeep();
    root.removeEventListener("click", click);
  };
}
