import { cn } from "../cn";

export interface StatRowOptions {
  /**
   * How many across once the row is wide enough: 2, 3, 4 or 6. Default 4. Narrower, it is always two; six goes
   * two, then three at a middle width, then six.
   */
  columns?: 2 | 3 | 4 | 6;
  class?: string;
}

// Rules go before every cell that is not first in its row (left) and under every row but the first (top), so a short
// last row leaves its empty places blank instead of filling them with a rule colour. Each width has its own set and
// the sets never meet, so none has to undo another.
const STAT_ROW_COLUMNS: Record<NonNullable<StatRowOptions["columns"]>, string> = {
  2: "*:nth-[2n]:border-l *:nth-[n+3]:border-t",
  3: "@max-2xl:*:nth-[2n]:border-l @max-2xl:*:nth-[n+3]:border-t @2xl:grid-cols-3 @2xl:*:not-nth-[3n+1]:border-l @2xl:*:nth-[n+4]:border-t",
  4: "@max-3xl:*:nth-[2n]:border-l @max-3xl:*:nth-[n+3]:border-t @3xl:grid-cols-4 @3xl:*:not-nth-[4n+1]:border-l @3xl:*:nth-[n+5]:border-t",
  // two, three from `@2xl`, six from `@5xl`; six across, the cells and the figure tighten so a value still fits
  6: [
    "@max-2xl:*:nth-[2n]:border-l @max-2xl:*:nth-[n+3]:border-t",
    "@2xl:@max-5xl:grid-cols-3 @2xl:@max-5xl:*:not-nth-[3n+1]:border-l @2xl:@max-5xl:*:nth-[n+4]:border-t",
    "@5xl:grid-cols-6 @5xl:*:not-nth-[6n+1]:border-l @5xl:*:nth-[n+7]:border-t",
    "@5xl:*:px-3 @5xl:*:py-2.5 @5xl:[&>*>[data-part=figure]>[data-part=value]]:text-2xl @5xl:[&>*>[data-part=figure]>[data-part=value]]:leading-8",
  ].join(" "),
};

/**
 * Classes for a row of `Stat`s with hairlines between them at every width: two across in a narrow box, `columns`
 * across in a wide one (`@2xl` for three, `@3xl` for four, measured on the row's own box, so a row in a side pane
 * stays two across). Six goes three across from `@2xl` and six from `@5xl`, where it tightens its own cells to
 * `px-3 py-2.5` and each Stat's figure to `text-2xl`. The root is a size container; the grid inside it
 * (`data-part="grid"`) holds the cells. Each direct child of the grid is a cell, padded `p-3.5`: restyle from the
 * root, `[&_[data-part=grid]>*]:p-2`.
 */
export const STAT_ROW = {
  /** The size container the grid measures. */
  root: (className?: string) => cn("@container min-w-0", className),
  /** The cells' grid, with the rules. */
  grid: ({ columns = 4 }: Pick<StatRowOptions, "columns"> = {}) =>
    cn("grid grid-cols-2 *:min-w-0 *:border-line *:p-3.5", STAT_ROW_COLUMNS[columns] ?? STAT_ROW_COLUMNS[4]),
};
