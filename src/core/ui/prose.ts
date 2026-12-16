/**
 * Class for long-form text such as rendered Markdown: 14 px sans on a 24 px line with a steady vertical rhythm.
 * It styles descendants by element (`p`, `ul` / `ol` / `li` including nested and task-list items, `blockquote`,
 * `a`, `strong`, `em`, `del`, inline `code`, `hr`, `img`, `table` / `th` / `td`) and headings by attribute
 * (`data-heading="1"` … `"4"` on any element, so a heading level is never hard-coded). Every rule has zero
 * specificity: a utility class on an element inside always wins. On a `span` (one line of it) it keeps the size,
 * leading and colour of what holds it. Defined in `kitbash.css`.
 */
export const PROSE_CLASS = "prose";

/** Classes for a text link outside `prose`: ink with a hairline underline that darkens on hover. */
export const LINK_CLASS =
  "rounded-xs text-ink underline decoration-ink-3 decoration-1 underline-offset-2 outline-none hover:decoration-ink focus-visible:focus-ring";
