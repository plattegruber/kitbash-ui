import { cn } from "../cn";
import { h, reuse, type VInput, type VNode } from "../vnode";
import { codeBlock, type CodeActionButton } from "./code-block";
import { cursor } from "./cursor";
import { PROSE_CLASS } from "./prose";

/*
 * A small Markdown reader for agent text. It turns text into a tree and the tree into VNodes, never into an HTML
 * string, so untrusted text cannot inject markup: raw HTML has no node type and stays text. The text may stop
 * anywhere (it is usually still arriving), so nothing here throws and nothing waits for a closing mark.
 */

// ── The tree ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface MdText {
  kind: "text";
  text: string;
}
/** A code span inside a sentence. */
export interface MdCode {
  kind: "code";
  text: string;
}
export interface MdEmphasis {
  kind: "em" | "strong" | "del";
  children: MdInline[];
}
export interface MdLink {
  kind: "link";
  /** Already vetted by `safeHref`: a link with any other target is never made. */
  href: string;
  title?: string;
  children: MdInline[];
}
export interface MdImage {
  kind: "image";
  /** Already vetted by `safeImageSrc`: an image with any other source becomes its `alt` text. */
  src: string;
  alt: string;
  title?: string;
}
/** A hard line break: two spaces or a backslash before the line end. */
export interface MdBreak {
  kind: "break";
}
export type MdInline = MdText | MdCode | MdEmphasis | MdLink | MdImage | MdBreak;

export interface MdParagraph {
  kind: "paragraph";
  children: MdInline[];
}
export interface MdHeading {
  kind: "heading";
  /** Number of `#`, 1–4; deeper headings are read as 4. */
  depth: number;
  children: MdInline[];
}
export interface MdCodeBlock {
  kind: "code";
  code: string;
  /** First word after the opening fence: "ts", "bash". */
  language?: string;
  /** The closing fence has not arrived: the block runs to the end of the text. */
  open?: boolean;
}
export interface MdQuote {
  kind: "quote";
  children: MdBlock[];
}
export interface MdItem {
  /** Set on a task-list item: `[x]` is true, `[ ]` is false. */
  checked?: boolean;
  children: MdBlock[];
}
export interface MdList {
  kind: "list";
  ordered: boolean;
  /** Number of the first item of an ordered list. */
  start?: number;
  /** No blank lines between or inside the items: their paragraphs are drawn without paragraph spacing. */
  tight: boolean;
  items: MdItem[];
}
/** A thematic break: `---`. */
export interface MdRule {
  kind: "rule";
}
export type MdAlign = "left" | "center" | "right" | null;
export interface MdTable {
  kind: "table";
  /** One entry per column. */
  align: MdAlign[];
  head: MdInline[][];
  /** Every row has exactly as many cells as `head`. */
  rows: MdInline[][][];
}
export type MdBlock = MdParagraph | MdHeading | MdCodeBlock | MdQuote | MdList | MdRule | MdTable;

// ── Limits that keep hostile input cheap ───────────────────────────────────────────────────────────────────────────

/** Quotes and lists nested deeper than this are read as plain paragraphs. */
const MAX_DEPTH = 8;
/** Emphasis marks kept waiting for a closer at one time; the oldest gives up first. */
const MAX_OPEN = 8;
/** Emphasis nested deeper than this is flattened to its text. */
const MAX_INLINE_DEPTH = 16;
/** Balanced brackets allowed inside a link target. */
const MAX_PARENS = 32;
/** `[` kept waiting for their `]` at one time; the oldest gives up first. Bounds how often a refused link's text is read again. */
const MAX_BRACKETS = 16;
/** Empty cells added to short table rows in one text. Past it a table ends, so a wide header cannot multiply the input. */
const MAX_PADDING = 10_000;

// ── Targets: what may become `href` and `src` ──────────────────────────────────────────────────────────────────────

// Browsers strip tabs and line ends out of a URL before reading its scheme, so a target holding any control
// character or line separator is refused outright instead of being cleaned.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Schemes a link may always use. */
const LINK_SCHEMES = new Set(["http", "https", "mailto"]);
/** Schemes that run something or reach what the page should not: refused, whatever an app allows. */
const NEVER_SCHEMES = new Set(["javascript", "vbscript", "data", "file", "blob", "filesystem", "about"]);
const NO_SCHEMES: ReadonlySet<string> = new Set();

/**
 * More schemes to allow, as a set: names in any case, with or without their colon. One that is not a scheme name
 * or is in the refused list is dropped.
 */
function schemeSet(schemes: readonly string[] | undefined): ReadonlySet<string> {
  if (!Array.isArray(schemes) || schemes.length === 0) return NO_SCHEMES;
  const out = new Set<string>();
  for (const raw of schemes) {
    const name = typeof raw === "string" ? raw.trim().replace(/:$/, "").toLowerCase() : "";
    if (/^[a-z][a-z0-9+.-]*$/.test(name) && !NEVER_SCHEMES.has(name)) out.add(name);
  }
  return out;
}

/** The schemes the parse in progress allows besides the usual ones (parsing is synchronous; see `withSchemes`). */
let parsing: ReadonlySet<string> = NO_SCHEMES;
function withSchemes<T>(schemes: ReadonlySet<string>, run: () => T): T {
  const before = parsing;
  parsing = schemes;
  try {
    return run();
  } finally {
    parsing = before;
  }
}

/**
 * The link target to use for `url`, or `null` when it must not become a link. Allowed: `http:`, `https:`, `mailto:`
 * (in any letter case), relative or fragment targets, and the app's own schemes in `schemes` (`["tower"]` keeps
 * `tower://run/42`). Refused: every other scheme, and always `javascript:`, `vbscript:`, `data:`, `file:`, `blob:`,
 * `filesystem:` and `about:` even when listed; anything containing a control character; and a relative target whose
 * first segment holds a colon. Surrounding whitespace is dropped and spaces are percent-encoded.
 */
export function safeHref(url: string, schemes?: readonly string[]): string | null {
  const allowed = schemes === undefined ? parsing : schemeSet(schemes);
  const target = String(url).trim();
  if (!target || CONTROL.test(target)) return null;
  const scheme = SCHEME.exec(target);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (!LINK_SCHEMES.has(name) && !allowed.has(name)) return null;
  } else {
    const cut = target.search(/[/?#]/);
    if ((cut < 0 ? target : target.slice(0, cut)).includes(":")) return null;
  }
  return target.replace(/ /g, "%20");
}

/**
 * The image source to use for `url`, or `null` when it must not be loaded. Allowed: `http:`, `https:` and
 * `data:image/png|jpeg|gif|webp`. Everything else, relative paths and SVG data included, is refused.
 */
export function safeImageSrc(url: string): string | null {
  const source = String(url).trim();
  if (!source || CONTROL.test(source)) return null;
  if (/^https?:/i.test(source)) return source.replace(/ /g, "%20");
  return /^data:image\/(?:png|jpeg|gif|webp)[;,]/i.test(source) && !/\s/.test(source) ? source : null;
}

// ── Inline text ────────────────────────────────────────────────────────────────────────────────────────────────────

/** A run of `*`, `_` or `~` that may still open or close emphasis. */
interface Delim {
  kind: "delim";
  ch: string;
  /** Marks not used up yet. */
  count: number;
  /** Length of the run as written. */
  orig: number;
  canOpen: boolean;
  canClose: boolean;
}
type Piece = MdInline | Delim;
/** A `[` or `![` waiting for its `]`. */
interface Bracket {
  /** Where its literal text sits among the pieces. */
  index: number;
  image: boolean;
  /** Links made before it opened. A link made since then is inside it, and a link may not hold a link. */
  links: number;
}

/** Every character that can start something other than plain text. "h" is there for bare `http…` URLs. */
const SPECIAL = /[\\`*_~[\]!<&\nh]/g;
const SPACE = /\s/;
const PUNCT = /[\p{P}\p{S}]/u;
const ASCII_PUNCT = /[!-/:-@[-`{-~]/;
const WORD = /[A-Za-z0-9]/;
// The common five, a non-breaking space, numbers, and the three names that can hide a scheme (`javascript&colon;`):
// those are resolved so the target check sees what a browser would.
const ENTITY_BODY = "&(?:#(\\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos|nbsp|colon|Tab|NewLine));";
const ENTITY = new RegExp(ENTITY_BODY, "y");
const ESCAPED = new RegExp(`\\\\([!-/:-@[-\`{-~])|${ENTITY_BODY}`, "g");
// any scheme, as CommonMark has it; `safeHref` then decides, and a refused one stays text, brackets and all
const AUTOLINK = /<(?:([a-z][a-z0-9+.-]{1,31}:[^\s<>]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+))>/iy;
const BARE_URL = /https?:\/\/[^\s<>]+/y;
/** Inside link text a URL ends where the text does: `[https://a.example](https://b.example)`. */
const BARE_URL_IN_BRACKETS = /https?:\/\/[^\s<>\]]+/y;
/** Punctuation that ends a sentence rather than a bare URL. */
const URL_TRAIL = "?!.,:;*_~'\"";
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  colon: ":",
  Tab: "\t",
  NewLine: "\n",
};

function entity(decimal: string | undefined, hex: string | undefined, name: string | undefined): string {
  if (name) return NAMED[name];
  const code = decimal ? parseInt(decimal, 10) : parseInt(hex!, 16);
  return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? "\ufffd" : String.fromCodePoint(code);
}

/** Resolve backslash escapes and entities, as a link target or title needs. */
const unescape = (s: string) =>
  s.replace(ESCAPED, (_, escaped?: string, decimal?: string, hex?: string, name?: string) =>
    escaped !== undefined ? escaped : entity(decimal, hex, name),
  );

/** How deeply each emphasis or link node nests, so absurd nesting can be flattened before it costs a deep tree. */
const NESTING = new WeakMap<MdInline, number>();
function nestingOf(nodes: MdInline[]): number {
  let deepest = 0;
  for (const node of nodes) deepest = Math.max(deepest, NESTING.get(node) ?? 0);
  return deepest;
}

function plain(nodes: MdInline[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.kind === "text" || node.kind === "code") out += node.text;
    else if (node.kind === "image") out += node.alt;
    else if (node.kind === "break") out += "\n";
    else out += plain(node.children);
  }
  return out;
}

/** Leftover marks become the characters they are; neighbouring text is joined. */
function settle(pieces: Piece[]): MdInline[] {
  const out: MdInline[] = [];
  for (const piece of pieces) {
    const node: MdInline = piece.kind === "delim" ? { kind: "text", text: piece.ch.repeat(piece.count) } : piece;
    const last = out[out.length - 1];
    if (node.kind !== "text") out.push(node);
    else if (last?.kind === "text") last.text += node.text;
    else if (node.text) out.push(node);
  }
  return out;
}

/**
 * Pair up emphasis marks. Each closer looks back over at most `MAX_OPEN` waiting openers, and everything between a
 * matched pair moves into the new node exactly once, so the work is linear however the marks are arranged.
 */
function emphasis(pieces: Piece[]): MdInline[] {
  const out: Piece[] = [];
  /** Indexes in `out` of the marks that may still open, oldest first. */
  const open: number[] = [];
  for (const piece of pieces) {
    if (piece.kind !== "delim") {
      out.push(piece);
      continue;
    }
    while (piece.canClose && piece.count > 0) {
      let slot = open.length - 1;
      for (; slot >= 0; slot--) {
        const opener = out[open[slot]] as Delim;
        if (opener.ch !== piece.ch) continue;
        // CommonMark's rule of three: `*a**b*` is one emphasis, not an emphasis that closes early
        const both = opener.canClose || piece.canOpen;
        if (both && (opener.orig + piece.orig) % 3 === 0 && (opener.orig % 3 !== 0 || piece.orig % 3 !== 0)) continue;
        break;
      }
      if (slot < 0) break;
      const at = open[slot];
      const opener = out[at] as Delim;
      const use = piece.ch === "~" || (opener.count >= 2 && piece.count >= 2) ? 2 : 1;
      const children = settle(out.splice(at + 1));
      opener.count -= use;
      piece.count -= use;
      open.length = slot + 1;
      if (opener.count === 0) {
        out.pop();
        open.pop();
      }
      const nesting = nestingOf(children) + 1;
      if (nesting > MAX_INLINE_DEPTH) {
        const mark = piece.ch.repeat(use);
        out.push({ kind: "text", text: mark + plain(children) + mark });
      } else {
        const node: MdEmphasis = { kind: piece.ch === "~" ? "del" : use === 2 ? "strong" : "em", children };
        NESTING.set(node, nesting);
        out.push(node);
      }
    }
    if (piece.count > 0) {
      if (piece.canOpen) {
        if (open.length === MAX_OPEN) open.shift();
        open.push(out.length);
      }
      out.push(piece);
    }
  }
  return settle(out);
}

function link(href: string, children: MdInline[], title?: string): MdLink {
  const node: MdLink = title ? { kind: "link", href, title, children } : { kind: "link", href, children };
  NESTING.set(node, nestingOf(children) + 1);
  return node;
}

/** A link may not hold a link: a bare URL that was linked inside link text goes back to being its text. */
function unlink(nodes: MdInline[]): MdInline[] {
  const out: MdInline[] = [];
  for (const node of nodes) {
    if (node.kind === "link") for (const child of node.children) out.push(child);
    else {
      if (node.kind === "em" || node.kind === "strong" || node.kind === "del") node.children = unlink(node.children);
      out.push(node);
    }
  }
  return out;
}

const skipSpace = (src: string, i: number) => {
  while (i < src.length && (src[i] === " " || src[i] === "\t" || src[i] === "\n")) i++;
  return i;
};

/** Read `(target "title")` starting at `at`. `null` when it is not there, or not all there yet. */
function linkTail(src: string, at: number): { end: number; dest: string; title?: string } | null {
  if (src[at] !== "(") return null;
  const n = src.length;
  let i = skipSpace(src, at + 1);
  let dest: string;
  if (src[i] === "<") {
    let j = i + 1;
    for (; j < n && src[j] !== ">"; j++) {
      if (src[j] === "\n" || src[j] === "<") return null;
      if (src[j] === "\\") j++;
    }
    if (j >= n) return null;
    dest = src.slice(i + 1, j);
    i = j + 1;
  } else {
    let j = i;
    let parens = 0;
    for (; j < n; j++) {
      const c = src[j];
      if (c === "\\" && j + 1 < n && ASCII_PUNCT.test(src[j + 1])) j++;
      else if (c === "(") {
        if (++parens > MAX_PARENS) return null;
      } else if (c === ")") {
        if (parens === 0) break;
        parens--;
      } else if (c <= " ") break;
    }
    if (parens !== 0) return null;
    dest = src.slice(i, j);
    i = j;
  }
  const afterDest = i;
  i = skipSpace(src, i);
  let title: string | undefined;
  const quote = src[i];
  if (i > afterDest && (quote === '"' || quote === "'" || quote === "(")) {
    const close = quote === "(" ? ")" : quote;
    let j = i + 1;
    for (; j < n && src[j] !== close; j++) {
      if (src[j] === "\\") j++;
      else if (quote === "(" && src[j] === "(") return null;
    }
    if (j >= n) return null;
    title = unescape(src.slice(i + 1, j));
    i = skipSpace(src, j + 1);
  }
  if (src[i] !== ")") return null;
  return { end: i + 1, dest: unescape(dest), title };
}

/** A bare `https://…` starting at `i`, without the punctuation that belongs to the sentence around it. */
function bareUrl(src: string, i: number, bracketed: boolean): string | null {
  // the pattern itself stops at the "]": cutting a longer match afterwards would read the rest of the line once per URL
  const pattern = bracketed ? BARE_URL_IN_BRACKETS : BARE_URL;
  pattern.lastIndex = i;
  const url = pattern.exec(src)?.[0];
  if (!url) return null;
  let surplus = 0;
  for (let j = 0; j < url.length; j++) surplus += url[j] === ")" ? 1 : url[j] === "(" ? -1 : 0;
  let end = url.length;
  while (end > 0) {
    const c = url[end - 1];
    if (URL_TRAIL.includes(c)) end--;
    else if (c === ")" && surplus > 0) {
      end--;
      surplus--;
    } else break;
  }
  return end > url.indexOf("//") + 2 ? url.slice(0, end) : null;
}

/** A code span keeps its text as written, apart from line ends and one space of padding on each side. */
function codeText(raw: string): string {
  const text = raw.replace(/\n/g, " ");
  return text.length > 2 && text.startsWith(" ") && text.endsWith(" ") && text.trim() !== "" ? text.slice(1, -1) : text;
}

function parseInline(src: string): MdInline[] {
  const out: Piece[] = [];
  const brackets: Bracket[] = [];
  let links = 0;
  /** Literal text since the last piece. */
  let text = "";
  const flush = () => {
    if (text) out.push({ kind: "text", text });
    text = "";
  };
  /** Start and length of every backtick run, found once, so looking for a closing run never rescans the text. */
  let ticks: number[] | undefined;
  let tick = 0;
  /** Run lengths already known to have no closing run ahead. */
  const unclosed = new Set<number>();
  /** Straight after `](` or `](<`: the target of a link that did not close (yet). It stays text, not a link itself. */
  const inTarget = (i: number) => {
    const at = src[i - 1] === "<" ? i - 1 : i;
    return src[at - 1] === "(" && src[at - 2] === "]";
  };

  const n = src.length;
  let i = 0;
  while (i < n) {
    SPECIAL.lastIndex = i;
    const hit = SPECIAL.exec(src);
    const at = hit ? hit.index : n;
    if (at > i) text += src.slice(i, at);
    if (!hit) break;
    i = at;
    const c = src[i];

    if (c === "\\") {
      const next = src[i + 1];
      if (next === "\n") {
        flush();
        out.push({ kind: "break" });
        i += 2;
      } else if (next !== undefined && ASCII_PUNCT.test(next)) {
        text += next;
        i += 2;
      } else {
        text += c;
        i++;
      }
    } else if (c === "\n") {
      // two or more spaces before the line end make the break a hard one
      let end = text.length;
      while (end > 0 && text[end - 1] === " ") end--;
      const hard = text.length - end >= 2;
      text = hard ? text.slice(0, end) : text.slice(0, end) + "\n";
      // handed over at every line end, so the pending text stays one line long however long the paragraph is
      flush();
      if (hard) out.push({ kind: "break" });
      i++;
    } else if (c === "`") {
      let len = 1;
      while (src[i + len] === "`") len++;
      if (!ticks) {
        ticks = [];
        const runs = /`+/g;
        for (let run = runs.exec(src); run; run = runs.exec(src)) ticks.push(run.index, run[0].length);
      }
      while (tick < ticks.length && ticks[tick] < i + len) tick += 2;
      let close = -1;
      if (!unclosed.has(len)) {
        for (let t = tick; t < ticks.length && close < 0; t += 2) if (ticks[t + 1] === len) close = ticks[t];
        if (close < 0) unclosed.add(len);
      }
      if (close < 0) {
        text += src.slice(i, i + len);
        i += len;
      } else {
        flush();
        out.push({ kind: "code", text: codeText(src.slice(i + len, close)) });
        i = close + len;
      }
    } else if (c === "*" || c === "_" || c === "~") {
      let len = 1;
      while (src[i + len] === c) len++;
      const before = i > 0 ? src[i - 1] : " ";
      const after = i + len < n ? src[i + len] : " ";
      const left = !SPACE.test(after) && (!PUNCT.test(after) || SPACE.test(before) || PUNCT.test(before));
      const right = !SPACE.test(before) && (!PUNCT.test(before) || SPACE.test(after) || PUNCT.test(after));
      // an underscore inside a word (snake_case) is never emphasis
      const canOpen = c === "_" ? left && (!right || PUNCT.test(before)) : left;
      const canClose = c === "_" ? right && (!left || PUNCT.test(after)) : right;
      // strikethrough is exactly two tildes: a single one usually means "about" (~5 min)
      if ((c === "~" && len !== 2) || (!canOpen && !canClose)) text += src.slice(i, i + len);
      else {
        flush();
        out.push({ kind: "delim", ch: c, count: len, orig: len, canOpen, canClose });
      }
      i += len;
    } else if (c === "[" || (c === "!" && src[i + 1] === "[")) {
      flush();
      out.push({ kind: "text", text: c === "!" ? "![" : "[" });
      if (brackets.length === MAX_BRACKETS) brackets.shift();
      brackets.push({ index: out.length - 1, image: c === "!", links });
      i += c === "!" ? 2 : 1;
    } else if (c === "]") {
      const bracket = brackets.pop();
      const tail = bracket && (bracket.image || bracket.links === links) ? linkTail(src, i + 1) : null;
      if (!bracket || !tail) {
        text += c;
        i++;
        continue;
      }
      flush();
      const children = emphasis(out.splice(bracket.index + 1));
      out.pop();
      if (bracket.image) {
        const source = safeImageSrc(tail.dest);
        const alt = plain(children);
        if (!source) text = alt;
        else
          out.push(
            tail.title ? { kind: "image", src: source, alt, title: tail.title } : { kind: "image", src: source, alt },
          );
      } else {
        const href = safeHref(tail.dest);
        // a refused target leaves the words and drops the link
        if (!href) for (const child of children) out.push(child);
        else {
          const label = unlink(children);
          // a link with nothing to click shows its target
          out.push(link(href, label.length > 0 ? label : [{ kind: "text", text: href }], tail.title));
          links++;
        }
      }
      i = tail.end;
    } else if (c === "<") {
      AUTOLINK.lastIndex = i;
      const found = inTarget(i) ? null : AUTOLINK.exec(src);
      const href = found ? safeHref(found[1] ?? `mailto:${found[2]}`) : null;
      if (found && href) {
        flush();
        out.push(link(href, [{ kind: "text", text: found[1] ?? found[2] }]));
        links++;
        i += found[0].length;
      } else {
        // raw HTML is not Markdown here: the bracket is a character like any other
        text += c;
        i++;
      }
    } else if (c === "&") {
      ENTITY.lastIndex = i;
      const found = ENTITY.exec(src);
      text += found ? entity(found[1], found[2], found[3]) : c;
      i += found ? found[0].length : 1;
    } else if (c === "h" && src.startsWith("http", i) && (i === 0 || !WORD.test(src[i - 1])) && !inTarget(i)) {
      const url = bareUrl(src, i, brackets.length > 0);
      const href = url ? safeHref(url) : null;
      if (url && href) {
        flush();
        out.push(link(href, [{ kind: "text", text: url }]));
        i += url.length;
      } else if (url) {
        // refused (a control character in it): all of it is text, so no later "http" inside it is tried against the same tail
        text += url;
        i += url.length;
      } else {
        text += c;
        i++;
      }
    } else {
      // "!" without a bracket, "h" without a URL
      text += c;
      i++;
    }
  }
  flush();
  return emphasis(out);
}

// ── Blocks ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const isBlank = (line: string) => line.trim() === "";

/** Width of the leading whitespace in columns; a tab reaches the next multiple of four. */
function indentOf(line: string, from = 0): number {
  let col = from;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if (c === 32) col++;
    else if (c === 9) col += 4 - (col % 4);
    else break;
  }
  return col - from;
}

/** Remove up to `width` columns of leading whitespace and leave everything after them, tabs included, alone. */
function dedent(line: string, width: number): string {
  let col = 0;
  let i = 0;
  for (; i < line.length && col < width; i++) {
    const c = line.charCodeAt(i);
    if (c === 32) col++;
    else if (c === 9) col += 4 - (col % 4);
    else break;
  }
  return col > width ? " ".repeat(col - width) + line.slice(i) : line.slice(i);
}

interface Fence {
  indent: number;
  ch: string;
  len: number;
  info: string;
}
function fenceOpen(line: string): Fence | null {
  const m = /^( {0,3})(`{3,}|~{3,})(.*)$/.exec(line);
  if (!m || (m[2][0] === "`" && m[3].includes("`"))) return null;
  return { indent: m[1].length, ch: m[2][0], len: m[2].length, info: m[3].trim() };
}
function fenceClose(line: string, fence: Fence): boolean {
  let i = 0;
  while (i < 3 && line[i] === " ") i++;
  let len = 0;
  while (line[i + len] === fence.ch) len++;
  return len >= fence.len && isBlank(line.slice(i + len));
}

function atxHeading(line: string): { depth: number; text: string } | null {
  const m = /^ {0,3}(#{1,6})(?=[ \t]|$)/.exec(line);
  if (!m) return null;
  let text = line.slice(m[0].length).trim();
  // an optional closing run of #, set off by a space
  let end = text.length;
  while (end > 0 && text[end - 1] === "#") end--;
  if (end === 0) text = "";
  else if (end < text.length && (text[end - 1] === " " || text[end - 1] === "\t")) text = text.slice(0, end).trimEnd();
  return { depth: Math.min(m[1].length, 4), text };
}

function isRule(line: string): boolean {
  const m = /^ {0,3}([-*_])/.exec(line);
  if (!m) return false;
  let count = 0;
  for (let i = m[0].length - 1; i < line.length; i++) {
    if (line[i] === m[1]) count++;
    else if (line[i] !== " " && line[i] !== "\t") return false;
  }
  return count >= 3;
}

const QUOTE = /^ {0,3}>/;

/** The text after a quote mark and its one optional space, or null. A tab after the mark is measured from where it sits. */
function quoteText(line: string): string | null {
  const m = QUOTE.exec(line);
  if (!m) return null;
  const at = m[0].length;
  if (line[at] === " ") return line.slice(at + 1);
  if (line[at] === "\t") return " ".repeat(3 - (at % 4)) + line.slice(at + 1);
  return line.slice(at);
}

interface Marker {
  ordered: boolean;
  /** The bullet character, or the delimiter after the number. A change of either starts a new list. */
  type: string;
  start: number;
  /** Columns a following line must be indented by to belong to the item. */
  width: number;
  /** Text of the first line after the marker. */
  rest: string;
}
function listMarker(line: string): Marker | null {
  const m = /^( {0,3})(?:([-+*])|(\d{1,9})([.)]))([ \t]+|$)/.exec(line);
  if (!m) return null;
  const head = m[1].length + (m[2] ? 1 : m[3].length + 1);
  const text = line.slice(m[0].length);
  // a tab after the marker reaches the next tab stop from where the marker ends
  const space = indentOf(m[5], head);
  // five or more spaces after the marker: the item starts with indented code, one space in
  const gap = text === "" || space > 4 ? 1 : space;
  return {
    ordered: !m[2],
    type: m[2] ?? m[4],
    start: m[3] ? Number(m[3]) : 1,
    width: head + gap,
    rest: text === "" ? "" : " ".repeat(space - gap) + text,
  };
}

/** Can this line end the paragraph before it? `containers` is false once quotes and lists are nested too deep. */
function startsBlock(line: string, containers: boolean): boolean {
  if (indentOf(line) >= 4) return false;
  if (fenceOpen(line) || atxHeading(line) || isRule(line)) return true;
  if (!containers) return false;
  if (QUOTE.test(line)) return true;
  const marker = listMarker(line);
  // only a list that starts at 1 may interrupt, so a sentence that wraps onto "1984. A year" stays a sentence
  return !!marker && marker.rest !== "" && (!marker.ordered || marker.start === 1);
}

/** Cells of one table row. A pipe after a backslash is part of its cell. */
function splitRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && row[row.length - 2] !== "\\") row = row.slice(0, -1);
  const cells: string[] = [];
  let from = 0;
  for (let i = 0; i <= row.length; i++) {
    if (i < row.length && (row[i] !== "|" || row[i - 1] === "\\")) continue;
    cells.push(row.slice(from, i).trim().replace(/\\\|/g, "|"));
    from = i + 1;
  }
  return cells;
}

function delimiterRow(line: string): MdAlign[] | null {
  if (!line.includes("-") || !/^[ \t|:-]+$/.test(line)) return null;
  const align: MdAlign[] = [];
  for (const cell of splitRow(line)) {
    if (!/^:?-+:?$/.test(cell)) return null;
    align.push(cell.startsWith(":") ? (cell.endsWith(":") ? "center" : "left") : cell.endsWith(":") ? "right" : null);
  }
  return align;
}

/** A table starts at `lines[i]` only once its delimiter row has arrived with a mark for every column. */
function tableHead(lines: string[], i: number): { align: MdAlign[]; head: string[] } | null {
  if (i + 1 >= lines.length || !lines[i].includes("|")) return null;
  const align = delimiterRow(lines[i + 1]);
  if (!align) return null;
  const head = splitRow(lines[i]);
  return head.length === align.length ? { align, head } : null;
}

/**
 * Follows the lines gathered into a quote or list item and tells whether they end in a paragraph: only then may the
 * next line continue it without the quote mark or the indent (a "lazy" line).
 */
function paragraphTracker() {
  let fence: Fence | null = null;
  let paragraph = false;
  return {
    push(line: string) {
      if (fence) {
        // the fence may sit inside quotes of its own: their marks are not what keeps it open
        if (fenceClose(line.replace(/^[ \t>]+/, ""), fence)) fence = null;
        paragraph = false;
        return;
      }
      // look through the quote marks and list markers on the line: what matters is the text they hold
      let text = line;
      for (let depth = 0; depth < MAX_DEPTH && indentOf(text) < 4 && !isRule(text); depth++) {
        const quote = quoteText(text);
        const marker = quote === null ? listMarker(text) : null;
        if (quote !== null) text = quote;
        else if (marker) text = marker.rest;
        else break;
      }
      if (isBlank(text)) paragraph = false;
      // an indented line continues a paragraph; after a marker, or with no paragraph to continue, it is code
      else if (indentOf(text) >= 4) paragraph = paragraph && text === line;
      else if ((fence = fenceOpen(text)) || atxHeading(text) || isRule(text)) paragraph = false;
      else paragraph = true;
    },
    open: () => paragraph,
  };
}

/** What is left of the limits that hold for one whole text. */
interface Budget {
  padding: number;
}

/** Where each block of a parse began and what was left of the budget there: enough to read on from that block later. */
interface Marks {
  start: number[];
  padding: number[];
}

/**
 * `last`: the final line of `lines` is the final line of the whole text, so more may be on its way.
 * `marks` and `from` (top level only): note where each block begins, and begin reading at a line a block began on.
 */
function parseBlocks(
  lines: string[],
  depth: number,
  budget: Budget,
  last: boolean,
  marks?: Marks,
  from = 0,
): { blocks: MdBlock[]; spaced: boolean } {
  const blocks: MdBlock[] = [];
  const containers = depth < MAX_DEPTH;
  /** A blank line stood between two blocks at this level: what makes a list loose. */
  let spaced = false;
  let gap = false;
  const n = lines.length;
  let i = from;
  while (i < n) {
    const line = lines[i];
    if (isBlank(line)) {
      gap = blocks.length > 0;
      i++;
      continue;
    }
    if (gap) spaced = true;
    gap = false;
    if (marks) {
      marks.start[blocks.length] = i;
      marks.padding[blocks.length] = budget.padding;
    }

    if (indentOf(line) >= 4) {
      let end = i + 1;
      for (let j = end; j < n && (isBlank(lines[j]) || indentOf(lines[j]) >= 4); j++)
        if (!isBlank(lines[j])) end = j + 1;
      const code: string[] = [];
      for (let j = i; j < end; j++) code.push(dedent(lines[j], 4));
      blocks.push({ kind: "code", code: code.join("\n") });
      i = end;
      continue;
    }

    const fence = fenceOpen(line);
    if (fence) {
      const body: string[] = [];
      let open = true;
      let j = i + 1;
      for (; j < n && open; j++) {
        if (fenceClose(lines[j], fence)) open = false;
        else body.push(dedent(lines[j], fence.indent));
      }
      const block: MdCodeBlock = { kind: "code", code: body.join("\n") };
      const language = fence.info.split(/\s/, 1)[0];
      if (language) block.language = language;
      if (open) block.open = true;
      blocks.push(block);
      i = j;
      continue;
    }

    const heading = atxHeading(line);
    if (heading) {
      blocks.push({ kind: "heading", depth: heading.depth, children: parseInline(heading.text) });
      i++;
      continue;
    }

    if (isRule(line)) {
      blocks.push({ kind: "rule" });
      i++;
      continue;
    }

    if (containers && QUOTE.test(line)) {
      const inner: string[] = [];
      const tail = paragraphTracker();
      let j = i;
      for (; j < n; j++) {
        const quoted = quoteText(lines[j]);
        // without the mark a line still belongs to the quote while it continues a paragraph; any list marker ends it
        const lazy = quoted === null && !isBlank(lines[j]) && tail.open() && !startsBlock(lines[j], containers);
        if (quoted === null && (!lazy || listMarker(lines[j]))) break;
        const content = quoted ?? lines[j];
        inner.push(content);
        tail.push(content);
      }
      blocks.push({ kind: "quote", children: parseBlocks(inner, depth + 1, budget, last && j === n).blocks });
      i = j;
      continue;
    }

    const first = containers ? listMarker(line) : null;
    // a lone "*" that ends the text is more often emphasis still arriving ("*", then "*note*") than an empty bullet
    if (first && !(last && i === n - 1 && line.trimStart() === "*")) {
      const items: MdItem[] = [];
      let tight = true;
      let marker = first;
      let at = i;
      for (;;) {
        const inner = [marker.rest];
        const tail = paragraphTracker();
        tail.push(marker.rest);
        let k = at + 1;
        let blanks = 0;
        for (; k < n; k++) {
          const l = lines[k];
          if (isBlank(l)) {
            blanks++;
            continue;
          }
          // an item whose first line is empty may be followed by content, but not across a blank line
          if (blanks > 0 && inner.length === 1 && marker.rest === "") break;
          const own = indentOf(l) >= marker.width;
          if (!own && (blanks > 0 || !tail.open() || listMarker(l) || startsBlock(l, containers))) break;
          for (; blanks > 0; blanks--) {
            inner.push("");
            tail.push("");
          }
          const content = own ? dedent(l, marker.width) : l;
          inner.push(content);
          tail.push(content);
        }
        const task = /^\[([ xX])\](?:[ \t]+|$)/.exec(inner[0]);
        if (task) inner[0] = inner[0].slice(task[0].length);
        const body = parseBlocks(inner, depth + 1, budget, last && k === n && blanks === 0);
        if (body.spaced) tight = false;
        items.push(task ? { checked: task[1] !== " ", children: body.blocks } : { children: body.blocks });

        const next = k < n && !isRule(lines[k]) ? listMarker(lines[k]) : null;
        if (!next || next.type !== marker.type) {
          // blank lines after the last item belong to whatever follows the list
          i = k - blanks;
          break;
        }
        if (blanks > 0) tight = false;
        marker = next;
        at = k;
      }
      blocks.push(
        first.ordered
          ? { kind: "list", ordered: true, start: first.start, tight, items }
          : { kind: "list", ordered: false, tight, items },
      );
      continue;
    }

    const table = tableHead(lines, i);
    if (table) {
      const rows: MdInline[][][] = [];
      let j = i + 2;
      for (; j < n && lines[j].includes("|") && !isBlank(lines[j]) && !startsBlock(lines[j], containers); j++) {
        const cells = splitRow(lines[j]);
        budget.padding -= Math.max(0, table.align.length - cells.length);
        if (budget.padding < 0) break;
        rows.push(table.align.map((_, column) => parseInline(cells[column] ?? "")));
      }
      blocks.push({ kind: "table", align: table.align, head: table.head.map((cell) => parseInline(cell)), rows });
      i = j;
      continue;
    }

    let j = i + 1;
    while (j < n && !isBlank(lines[j]) && !startsBlock(lines[j], containers) && !tableHead(lines, j)) j++;
    const text: string[] = [];
    for (let k = i; k < j; k++) text.push(lines[k].trimStart());
    blocks.push({ kind: "paragraph", children: parseInline(text.join("\n").trimEnd()) });
    i = j;
  }
  return { blocks, spaced };
}

/**
 * Read Markdown into a tree of blocks. Understands paragraphs, `#` headings, fenced and indented code, block quotes,
 * ordered, unordered and task lists, thematic breaks and GFM tables; inside them code spans, emphasis, strong,
 * `~~strikethrough~~`, links, autolinks, bare URLs, images, backslash escapes, the common entities and hard line
 * breaks. Raw HTML is text. Link and image targets are already vetted (`safeHref`, `safeImageSrc`). The text may stop
 * anywhere: an unclosed fence is an open code block, an unclosed emphasis or link is the characters as typed, and a
 * table without its delimiter row is a paragraph. Never throws.
 */
export function parseMarkdown(text: string, options: MarkdownParseOptions = {}): MdBlock[] {
  if (typeof text !== "string" || text === "") return [];
  return withSchemes(schemeSet(options.schemes), () => parseWhole(text));
}

function parseWhole(text: string): MdBlock[] {
  // a byte order mark is not text: left in, it would keep the first line from being a heading or a list
  const lines = text
    .replace(/^\ufeff/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\0/g, "\ufffd")
    .split("\n");
  return parseBlocks(lines, 0, { padding: MAX_PADDING }, true).blocks;
}

/** How links are read. */
export interface MarkdownParseOptions {
  /** More link schemes to keep, beyond `http`, `https` and `mailto`: an app's own (`["tower"]`). See `safeHref`. */
  schemes?: readonly string[];
}

/** What a growing parser keeps between calls. `lines` is its own and grows in place. */
interface Grown {
  text: string;
  lines: string[];
  blocks: MdBlock[];
  marks: Marks;
}

/**
 * How many whole lines must lie between the start of the block after this one and the line that may still grow,
 * before a block counts as settled. A block ends at a line that says so, and the paragraph and table rules read one
 * line further (the row under a table head); a margin of three leaves every line they read complete.
 */
const SETTLED_MARGIN = 3;

/**
 * A parser that remembers. Hand it a text, then the same text with more at the end (a message that is arriving),
 * and it reads only the end again: the blocks that can no longer change are the very same objects as last time, so
 * whatever was drawn for them can be kept. Any other text is read from the start. Same result as `parseMarkdown`.
 */
export function markdownParser(options: MarkdownParseOptions = {}): (text: string) => MdBlock[] {
  const schemes = schemeSet(options.schemes);
  const read = grow();
  return (text) => withSchemes(schemes, () => read(text));
}

function grow(): (text: string) => MdBlock[] {
  let prev: Grown | null = null;
  const whole = (text: string): MdBlock[] => {
    const lines = text
      .replace(/^\ufeff/, "")
      .replace(/\r\n?/g, "\n")
      .replace(/\0/g, "\ufffd")
      .split("\n");
    const marks: Marks = { start: [], padding: [] };
    const blocks = parseBlocks(lines, 0, { padding: MAX_PADDING }, true, marks).blocks;
    prev = { text, lines, blocks, marks };
    return blocks;
  };
  return (text) => {
    if (typeof text !== "string" || text === "") {
      prev = null;
      return [];
    }
    if (!prev || text.length < prev.text.length || !text.startsWith(prev.text)) return whole(text);
    if (text.length === prev.text.length) return prev.blocks;

    const { lines, marks } = prev;
    const before = lines.length;
    let more = text.slice(prev.text.length);
    // a line break split over two arrivals ("\r", then "\n") was already counted when its first half came
    if (prev.text.endsWith("\r") && more.startsWith("\n")) more = more.slice(1);
    const added = more.replace(/\r\n?/g, "\n").replace(/\0/g, "\ufffd").split("\n");
    lines[before - 1] += added[0];
    for (let k = 1; k < added.length; k++) lines.push(added[k]);

    // blocks that ended well before the line that could still grow are settled: read on from the first that is not
    let keep = 0;
    while (keep + 1 < prev.blocks.length && marks.start[keep + 1] <= before - 1 - SETTLED_MARGIN) keep++;
    while (keep > 0 && typeof marks.start[keep] !== "number") keep--;
    if (keep === 0) {
      prev = null;
      const again: Marks = { start: [], padding: [] };
      const blocks = parseBlocks(lines, 0, { padding: MAX_PADDING }, true, again).blocks;
      prev = { text, lines, blocks, marks: again };
      return blocks;
    }
    const tail: Marks = { start: [], padding: [] };
    const rest = parseBlocks(lines, 0, { padding: marks.padding[keep] }, true, tail, marks.start[keep]).blocks;
    const blocks = prev.blocks.slice(0, keep).concat(rest);
    prev = {
      text,
      lines,
      blocks,
      marks: {
        start: marks.start.slice(0, keep).concat(tail.start),
        padding: marks.padding.slice(0, keep).concat(tail.padding),
      },
    };
    return blocks;
  };
}

/** The messages being drawn now, most recent first: `markdown()` finds the one a text continues. */
const growing: { text: string; schemes: string; parse: (text: string) => MdBlock[] }[] = [];
const MAX_GROWING = 16;

/** Parse for drawing: a text that continues one drawn before is read from where that one settled. */
function parseGrowing(text: string, schemes?: readonly string[]): MdBlock[] {
  if (typeof text !== "string" || text === "") return [];
  const allowed = schemeSet(schemes);
  // what was read with other schemes allowed is not this text's reading
  const key = [...allowed].sort().join(" ");
  let found = -1;
  for (let k = 0; k < growing.length; k++) {
    const known = growing[k].text;
    if (
      growing[k].schemes === key &&
      known.length <= text.length &&
      (found < 0 || known.length > growing[found].text.length) &&
      text.startsWith(known)
    )
      found = k;
  }
  const entry =
    found < 0 ? { text, schemes: key, parse: markdownParser({ schemes: [...allowed] }) } : growing.splice(found, 1)[0];
  const blocks = entry.parse(text);
  entry.text = text;
  growing.unshift(entry);
  if (growing.length > MAX_GROWING) growing.pop();
  return blocks;
}

// ── Drawing ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface MarkdownProps {
  /** Markdown source. It may stop anywhere: an unfinished fence, link or table is a normal input. */
  text: string;
  /** Heading level a `#` heading gets; `##` is one deeper, and so on. Default 3. */
  level?: number;
  /** More text is on its way: draws the blinking cursor at the end of the last block. */
  live?: boolean;
  /**
   * More link schemes to keep, beyond `http`, `https` and `mailto`: an app's own (`["tower"]` keeps `tower://run/42`
   * a link). Handle the click yourself; such a link does not open in a new tab. `javascript`, `data`, `file` and the
   * like are refused whatever this says (see `safeHref`).
   */
  schemes?: readonly string[];
  /**
   * One line of text, for a title, an option's label or a table cell: inline syntax only (emphasis, code, links and
   * autolinks), block syntax stays text, an image is its alt text, and line ends are spaces. The root is a `span`
   * with no block inside it, in the size and colour of what holds it. Default false.
   */
  inline?: boolean;
  /**
   * Buttons for a fenced block, in its header: return them for the blocks that take one (`language === "sh"`), nothing
   * for the rest. The blocks are the ones this reads, so an app needs no parser of its own. Asked at each drawing and
   * again at the press. A block still arriving (`live`, its fence not closed) is not asked about: half a command must
   * not be run. The shells make the buttons work; elsewhere call `attachCodeActions`.
   */
  codeActions?: CodeActions;
  class?: string;
}

/** A fenced or indented code block, as `codeActions` is given it. */
export interface MarkdownCode {
  /** The text of the block exactly as written, which is not always what is drawn (`showMarks`). */
  code: string;
  /** First word after the opening fence: "ts", "bash". */
  language?: string;
  /** Its place among the text's code blocks, from 0, those inside lists and quotes included. */
  index: number;
}

export interface CodeAction extends CodeActionButton {
  /** Called when the button is pressed, with the block it stands on. */
  onAction: (block: MarkdownCode) => void;
}
export type CodeActions = (block: MarkdownCode) => readonly CodeAction[] | null | undefined | false;

const ALIGN: Record<string, string> = { left: "text-left", center: "text-center", right: "text-right" };

function inline(nodes: MdInline[]): VInput[] {
  return nodes.map((node): VInput => {
    switch (node.kind) {
      case "text":
        return node.text;
      case "code":
        return h("code", null, node.text);
      case "break":
        return h("br");
      case "image":
        return h("img", { src: node.src, alt: node.alt, title: node.title || undefined, loading: "lazy" });
      case "link":
        return h(
          "a",
          {
            href: node.href,
            title: node.title || undefined,
            rel: "noreferrer",
            // only a link that leaves the app opens beside it
            target: /^(?:https?:|\/\/)/i.test(node.href) ? "_blank" : undefined,
          },
          inline(node.children),
        );
      default:
        return h(node.kind, null, inline(node.children));
    }
  });
}

/** The cursor goes at the end of the last block: `tail` is handed down to whatever is drawn last. */
const caret = (tail: boolean) => tail && cursor();

/** A copy of `node` with `extra` as the last child of its first `tag` element; `node` itself when it has none. */
function appendInside(node: VNode, tag: string, extra: VNode): VNode {
  if (node.tag === tag) return { ...node, children: [...node.children, extra] };
  let found = false;
  const children = node.children.map((child) => {
    if (found || typeof child === "string") return child;
    const next = appendInside(child, tag, extra);
    found = next !== child;
    return next;
  });
  return found ? { ...node, children } : node;
}

function listItem(
  item: MdItem,
  index: number,
  tight: boolean,
  level: number,
  tail: boolean,
  buttons?: CodeButtons,
): VNode {
  const task = item.checked !== undefined;
  const last = item.children.length - 1;
  // in a tight list the words stand directly in the item, unless a block other than a nested list needs room below them
  const bare = tight && item.children.every((child) => child.kind === "paragraph" || child.kind === "list");
  return h(
    "li",
    { key: index },
    task &&
      h("input", {
        // keyed by state, so a shell swaps the box instead of changing a control it does not own
        key: item.checked ? "checked" : "unchecked",
        type: "checkbox",
        disabled: "",
        checked: item.checked ? "" : undefined,
        "aria-label": "Task",
      }),
    item.children.map((child, i) => {
      if (child.kind !== "paragraph") return block(child, i, level, tail && i === last, buttons);
      const end = tail && i === last;
      const content = [inline(child.children), caret(end)];
      if (bare) return content;
      // a paragraph that came to nothing (an image that was refused and had no alt text) takes no line
      if (child.children.length === 0 && !end) return null;
      // the first paragraph of a task stays on the line of its box
      return h("p", { key: `${i}:paragraph`, class: task && i === 0 ? "inline" : undefined }, content);
    }),
    caret(tail && last < 0),
  );
}

function block(node: MdBlock, index: number, level: number, tail: boolean, buttons?: CodeButtons): VInput {
  // index + kind: a growing message keeps the blocks it already has, and a block that changes kind is replaced
  const key = `${index}:${node.kind}`;
  switch (node.kind) {
    case "paragraph":
      // a paragraph that came to nothing (an image that was refused and had no alt text) takes no line
      if (node.children.length === 0) return tail && h("p", { key }, cursor());
      return h("p", { key }, inline(node.children), caret(tail));
    case "heading":
      // an empty heading (a lone "#" mid-stream) is not announced as one
      if (node.children.length === 0) return tail && h("p", { key }, cursor());
      return h(
        "p",
        { key, role: "heading", "aria-level": level + node.depth - 1, "data-heading": node.depth },
        inline(node.children),
        caret(tail),
      );
    case "code": {
      const view = codeBlock({
        code: node.code,
        language: node.language,
        label: node.language ? `Code, ${node.language}` : "Code",
        actions: buttons?.get(node),
      });
      return { ...(tail ? appendInside(view, "code", cursor()) : view), key };
    }
    case "quote":
      return h(
        "blockquote",
        { key },
        node.children.map((child, i) => block(child, i, level, tail && i === node.children.length - 1, buttons)),
        caret(tail && node.children.length === 0),
      );
    case "list":
      return h(
        node.ordered ? "ol" : "ul",
        { key, start: node.ordered && node.start !== 1 ? node.start : undefined },
        node.items.map((item, i) => listItem(item, i, node.tight, level, tail && i === node.items.length - 1, buttons)),
      );
    case "rule":
      return [h("hr", { key }), tail && h("p", { key: `${index}:cursor` }, cursor())];
    case "table": {
      const cell = (tag: string, content: MdInline[], column: number, end: boolean) =>
        h(
          tag,
          { scope: tag === "th" ? "col" : undefined, class: ALIGN[node.align[column] ?? ""] },
          inline(content),
          caret(end),
        );
      const lastRow = node.rows.length - 1;
      const lastColumn = node.align.length - 1;
      return h(
        "div",
        // a wide table scrolls sideways inside the text, and takes focus so the keyboard can scroll it
        {
          key,
          role: "group",
          "aria-label": "Table",
          tabindex: 0,
          class: "relative overflow-x-auto outline-none focus-visible:focus-ring",
        },
        h(
          "table",
          null,
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              node.head.map((content, c) => cell("th", content, c, tail && lastRow < 0 && c === lastColumn)),
            ),
          ),
          lastRow >= 0 &&
            h(
              "tbody",
              null,
              node.rows.map((row, r) =>
                h(
                  "tr",
                  null,
                  row.map((content, c) => cell("td", content, c, tail && r === lastRow && c === lastColumn)),
                ),
              ),
            ),
        ),
      );
    }
  }
}

/** The buttons of each code block that has some. */
type CodeButtons = Map<MdCodeBlock, readonly CodeAction[]>;

/** Every code block in `blocks`, in the order they are read. */
function codeIn(blocks: readonly MdBlock[], out: MdCodeBlock[] = []): MdCodeBlock[] {
  for (const node of blocks) {
    if (node.kind === "code") out.push(node);
    else if (node.kind === "quote") codeIn(node.children, out);
    else if (node.kind === "list") for (const item of node.items) codeIn(item.children, out);
  }
  return out;
}

/** What the app wants on each code block. One that is still arriving is passed over. */
function codeButtons(blocks: readonly MdBlock[], live: boolean | undefined, ask: CodeActions): CodeButtons {
  const buttons: CodeButtons = new Map();
  codeIn(blocks).forEach((node, index) => {
    if (live && node.open) return;
    const actions = ask({ code: node.code, language: node.language, index });
    if (actions && actions.length > 0) buttons.set(node, actions);
  });
  return buttons;
}

/** Blocks drawn with buttons, by the block: the drawing before, for `reuse`. */
const buttoned = new WeakMap<MdBlock, VNode>();

/** What was drawn for a block, so a block that did not change is the same VNode and costs the renderers nothing. */
const drawings = new WeakMap<MdBlock, { index: number; level: number; node: VInput }>();

function drawn(node: MdBlock, index: number, level: number, tail: boolean, buttons?: CodeButtons): VInput {
  // the block that carries the cursor is drawn each time: it is the one that is changing
  if (tail) return block(node, index, level, true, buttons);
  // buttons are the app's to change from one drawing to the next, so a block that has some is drawn again; what it
  // comes to is kept where it is the same
  if (buttons && codeIn([node]).some((code) => buttons.has(code))) {
    const next = block(node, index, level, false, buttons) as VNode;
    const kept = reuse(buttoned.get(node), next);
    buttoned.set(node, kept);
    return kept;
  }
  const made = drawings.get(node);
  if (made && made.index === index && made.level === level) return made.node;
  const fresh = block(node, index, level, false);
  drawings.set(node, { index, level, node: fresh });
  return fresh;
}

/**
 * Markdown as long-form text: a `prose` block of paragraphs, headings, lists, quotes, tables and code. Built for agent
 * output, so the text is untrusted and may be half-arrived: raw HTML is shown as text, only `http:`, `https:`,
 * `mailto:` and relative links become links, and every prefix of a message draws. Headings are `role="heading"`
 * paragraphs starting at `level`, never fixed `h1`…`h6`. Fenced code is a `codeBlock`. A text that continues one
 * drawn before (a message arriving) is read from where it last settled, and its settled blocks are the same VNodes.
 */
export function markdown({
  text,
  level = 3,
  live,
  schemes,
  inline: oneLine,
  codeActions,
  class: className,
}: MarkdownProps): VNode {
  if (oneLine) return markdownLine(text, schemes, live, className);
  const blocks = parseGrowing(text, schemes);
  const buttons = codeActions && codeButtons(blocks, live, codeActions);
  const base = Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 3;
  return h(
    "div",
    { "data-part": "prose", class: cn(PROSE_CLASS, className) },
    blocks.map((node, i) => drawn(node, i, base, !!live && i === blocks.length - 1, buttons)),
    // nothing has arrived yet: the cursor waits where the first paragraph will be
    live && blocks.length === 0 && h("p", { key: "0:paragraph" }, cursor()),
  );
}

/** The props the text was drawn with, read at the press. */
export type CodeActionHandlers = Pick<MarkdownProps, "text" | "schemes" | "live" | "codeActions">;

/**
 * Make the `codeActions` buttons of a drawn Markdown text work. `root` is the element `markdown()` drew, or one around it
 * alone. A press reads the text again as it was drawn, finds the block the button stands on and calls that action's
 * `onAction`. `on` is read at the press, so a shell attaches once and keeps it current. Returns a cleanup function.
 */
export function attachCodeActions(root: Element, on: CodeActionHandlers): () => void {
  const click = (e: Event) => {
    if (!on.codeActions || !(e.target instanceof Element)) return;
    const button = e.target.closest("[data-code-action]");
    if (!button || !root.contains(button)) return;
    const source = button.closest('[data-part="header"]')?.parentElement?.querySelector('pre[data-part="code"]');
    const index = source ? [...root.querySelectorAll('pre[data-part="code"]')].indexOf(source) : -1;
    const node = codeIn(parseGrowing(on.text, on.schemes))[index];
    if (!node || (on.live && node.open)) return;
    const block: MarkdownCode = { code: node.code, language: node.language, index };
    const actions = on.codeActions(block);
    const action = actions && actions[Number(button.getAttribute("data-code-action"))];
    if (action && !action.disabled) action.onAction(block);
  };
  root.addEventListener("click", click);
  return () => root.removeEventListener("click", click);
}

/** What may stand in one line: an image becomes its alt text, a break a space. */
function onLine(nodes: MdInline[]): MdInline[] {
  return nodes.map((node): MdInline => {
    switch (node.kind) {
      case "image":
        return { kind: "text", text: node.alt };
      case "break":
        return { kind: "text", text: " " };
      case "text":
      case "code":
        return node;
      default:
        return { ...node, children: onLine(node.children) };
    }
  });
}

/** `markdown({ inline: true })`: the text read as one line of inline syntax, in a `span`. */
function markdownLine(
  text: string,
  schemes: readonly string[] | undefined,
  live: boolean | undefined,
  className?: string,
) {
  // a line end (with the spaces around it, and the backslash of a hard break) is a space; nothing else of a block is read
  const line =
    typeof text === "string" ? text.replace(/\0/g, "\ufffd").replace(/[ \t]*\\?(?:\r\n?|\n)[ \t]*/g, " ") : "";
  const nodes = line === "" ? [] : withSchemes(schemeSet(schemes), () => onLine(parseInline(line)));
  return h(
    "span",
    // `prose` in a span takes the size, leading and colour of what holds it: a title stays a title
    { "data-part": "prose", class: cn(PROSE_CLASS, className) },
    inline(nodes),
    caret(!!live),
  );
}
