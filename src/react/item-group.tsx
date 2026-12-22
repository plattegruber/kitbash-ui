"use client";

import { useEffect, useId, useRef, useState, type HTMLAttributes, type Key, type ReactNode } from "react";
import { focusRevealed, ITEM_GROUP, itemGroupFold, itemGroupIds, type ItemGroupOptions } from "../core/ui/item-group";
import { type ReactProps } from "./view";

export type ItemGroupProps<T> = ReactProps<ItemGroupOptions> &
  Omit<HTMLAttributes<HTMLDivElement>, "title"> & {
    /** The heading. */
    title: ReactNode;
    items: T[];
    /** Draws one item; it is placed in the group's `<li>`. */
    item: (item: T, index: number) => ReactNode;
    /** A stable key for each item. Default: its index. */
    itemKey?: (item: T, index: number) => Key;
    /** Called with the state the reader asked for. When `expanded` is set, apply it there: the component follows the prop. */
    onExpandedChange?: (expanded: boolean) => void;
  };
/**
 * A heading with a count over a list that folds after `limit` items (default 3), with a "Show N more" button that
 * becomes "Show fewer". Unfolding moves focus to the first item it revealed; folding leaves it on the button. With
 * no items, the group says so in one line (`empty`).
 */
export function ItemGroup<T>({
  title,
  items,
  item,
  itemKey,
  count,
  limit = 3,
  expanded,
  defaultExpanded,
  onExpandedChange,
  level = 3,
  empty = "Nothing here.",
  className,
  ...props
}: ItemGroupProps<T>) {
  const ids = itemGroupIds(useId());
  const [own, setOwn] = useState(defaultExpanded ?? false);
  const open = expanded ?? own;
  const fold = itemGroupFold({ total: items.length, limit, expanded: open });
  const list = useRef<HTMLUListElement>(null);
  // set by a press that unfolds; the effect after the render that shows the new items moves focus there
  const reveal = useRef<number | null>(null);
  useEffect(() => {
    if (open && reveal.current !== null) focusRevealed(list.current, reveal.current);
    reveal.current = null;
  }, [open]);
  const Heading = `h${level}` as const;
  return (
    <div {...props} className={ITEM_GROUP.root(className)}>
      <Heading id={ids.title} className={ITEM_GROUP.heading}>
        <span data-part="title" className={ITEM_GROUP.title}>
          {title}
        </span>
        <span data-part="count" className={ITEM_GROUP.count}>
          {count ?? items.length}
        </span>
      </Heading>
      {items.length === 0 ? (
        <p data-part="empty" className={ITEM_GROUP.empty}>
          {empty}
        </p>
      ) : (
        <ul ref={list} id={ids.list} aria-labelledby={ids.title} data-part="items" className={ITEM_GROUP.list}>
          {items.slice(0, fold.shown).map((it, i) => (
            <li key={itemKey ? itemKey(it, i) : i} data-part="item" className={ITEM_GROUP.item}>
              {item(it, i)}
            </li>
          ))}
        </ul>
      )}
      {fold.more && (
        <button
          type="button"
          data-part="more"
          aria-expanded={open}
          aria-controls={ids.list}
          className={ITEM_GROUP.more}
          onClick={() => {
            const next = !open;
            reveal.current = next ? fold.shown : null;
            if (expanded === undefined) setOwn(next);
            onExpandedChange?.(next);
          }}
        >
          {fold.more}
        </button>
      )}
    </div>
  );
}
