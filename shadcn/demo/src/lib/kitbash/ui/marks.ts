/**
 * Marks that turn the order of the letters around them (the Unicode embeddings, overrides and isolates). They draw
 * nothing themselves, so with one a name can be shown as another: `a<U+202E>gnp.exe` reads "aexe.png".
 */
const TURNS = /[‪-‮⁦-⁩]/g;

/**
 * Text someone else wrote (an agent, a tool, a file), for a place where the reader decides on it: a mark that would
 * reorder the letters is written out as `<U+202E>` instead of being obeyed. Other text comes back as it is.
 */
export function showMarks(text: string): string {
  return text.replace(TURNS, (mark) => `<U+${mark.charCodeAt(0).toString(16).toUpperCase()}>`);
}
