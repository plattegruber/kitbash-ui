// What both shells draw around each shot: a row on paper, named for its baseline. The script photographs each
// `[data-shot]` element, once in each theme: it sets `data-theme` on the page (as an app does; the tokens SVG reads
// resolve there), so each scene is drawn once. The layout is inline styles, so it does not depend on what Tailwind
// finds in this folder.
export const PAGE_STYLE = "display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px;padding:16px";
// `will-change` puts each shot on a compositor layer of its own, rasterised from its own corner: a shot is drawn the
// same to the pixel wherever it lands on the page, so adding a shot, or drawing a few in the Svelte shell, moves no
// other shot's pixels.
export const SHOT_STYLE =
  "display:flex;align-items:flex-start;gap:12px;padding:8px;width:max-content;will-change:transform";
export const SHOT_CLASS = "bg-paper text-ink";
