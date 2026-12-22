export interface DiffLine {
  kind: "add" | "remove" | "same";
  text: string;
  /** 1-based line number in the old text. Absent on added lines. */
  oldNo?: number;
  /** 1-based line number in the new text. Absent on removed lines. */
  newNo?: number;
}

/** A run of changes with the unchanged lines around it, as in a unified diff (`@@ -oldStart,oldLines +newStart,newLines @@`). */
export interface DiffHunk {
  /** First old line the hunk covers; when it covers none (a pure insertion), the line it follows (0 at the top). */
  oldStart: number;
  oldLines: number;
  /** First new line the hunk covers; when it covers none (a pure deletion), the line it follows (0 at the top). */
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

/** Past this many added plus removed lines, a changed stretch is shown as one replacement instead of being aligned. */
const MAX_EDITS = 4000;
/** Line comparisons allowed while aligning one stretch, so repetitive text cannot stall the page. */
const MAX_COMPARISONS = 20_000_000;

type Kind = DiffLine["kind"];

/** Lines of a text. `\r\n` and `\n` both end a line; a final line ending does not start another, empty, line. */
function splitLines(text: string | null): string[] {
  if (!text) return [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * The shortest edit script between two id lists (Myers, 1986), last edit first, or null when it would take more
 * than `MAX_EDITS` edits. Time and memory grow with the number of edits, not with the length of the texts, so a
 * long file with a few changes is cheap.
 */
function shortestEdits(x: Int32Array, y: Int32Array): Kind[] | null {
  const n = x.length,
    m = y.length;
  // lines only one side has must each be an edit: when that alone is too many, do not start
  const count = new Map<number, number>();
  for (const id of x) count.set(id, (count.get(id) ?? 0) + 1);
  let shared = 0;
  for (const id of y) {
    const left = count.get(id) ?? 0;
    if (left > 0) (count.set(id, left - 1), shared++);
  }
  if (n + m - 2 * shared > MAX_EDITS) return null;
  const max = Math.min(n + m, MAX_EDITS);
  // v[k + max + 1] = how far along x the best path on diagonal k (= x index − y index) has got
  const v = new Int32Array(2 * max + 3);
  const at = max + 1;
  // before[d] = v as step d found it, on the d diagonals that step reads
  const Reach = n < 65536 ? Uint16Array : Int32Array;
  const before: (Uint16Array | Int32Array)[] = [];
  let comparisons = 0;
  for (let d = 0; d <= max; d++) {
    const seen = new Reach(d);
    for (let t = 0; t < d; t++) seen[t] = v[at - (d - 1) + 2 * t];
    before.push(seen);
    for (let k = -d; k <= d; k += 2) {
      // step down from the diagonal above (an addition) or right from the one below (a removal), whichever is further
      let i = k === -d || (k !== d && v[at + k - 1] < v[at + k + 1]) ? v[at + k + 1] : v[at + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) {
        i++;
        j++;
        comparisons++;
      }
      v[at + k] = i;
      if (i < n || j < m) continue;
      // arrived: walk the steps back
      const kinds: Kind[] = [];
      for (let step = d; step > 0; step--) {
        const was = before[step];
        const reach = (diagonal: number) => was[(diagonal + step - 1) / 2];
        const diagonal = i - j;
        const from =
          diagonal === -step || (diagonal !== step && reach(diagonal - 1) < reach(diagonal + 1))
            ? diagonal + 1
            : diagonal - 1;
        const fromI = reach(from),
          fromJ = fromI - from;
        for (; i > fromI && j > fromJ; i--, j--) kinds.push("same");
        kinds.push(i === fromI ? "add" : "remove");
        i = fromI;
        j = fromJ;
      }
      for (; i > 0; i--) kinds.push("same");
      return kinds;
    }
    if (comparisons > MAX_COMPARISONS) return null;
  }
  return null;
}

/** One kind per line of the result: unchanged ends are set aside first, then the stretch between them is aligned. */
function alignLines(a: string[], b: string[]): Kind[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const n = a.length - head - tail,
    m = b.length - head - tail;
  const kinds: Kind[] = Array<Kind>(head).fill("same");
  const run = (kind: Kind, count: number) => {
    for (let k = 0; k < count; k++) kinds.push(kind);
  };
  // compare numbers, not strings: each distinct line gets an id
  const ids = new Map<string, number>();
  const idOf = (line: string) => ids.get(line) ?? (ids.set(line, ids.size), ids.size - 1);
  const edits =
    n > 0 && m > 0
      ? shortestEdits(
          Int32Array.from({ length: n }, (_, i) => idOf(a[head + i])),
          Int32Array.from({ length: m }, (_, j) => idOf(b[head + j])),
        )
      : null;
  if (!edits) {
    // one side is empty, or the two have too little in common to be worth aligning: one replacement
    run("remove", n);
    run("add", m);
  } else {
    // within one change, every removal is listed before every addition, as a reader expects
    let removed = 0,
      added = 0;
    for (let e = edits.length - 1; e >= -1; e--) {
      if (edits[e] === "remove") removed++;
      else if (edits[e] === "add") added++;
      else {
        run("remove", removed);
        run("add", added);
        removed = added = 0;
        if (e >= 0) kinds.push("same");
      }
    }
  }
  run("same", tail);
  return kinds;
}

/**
 * Pure helper: the line-by-line difference between two texts, as hunks with `context` unchanged lines around each
 * change (default 3). `null` old text means a new file: every line is an addition. Identical texts give `[]`.
 * Line endings are not compared. A stretch that differs by more than 4,000 lines is reported as one replacement.
 */
export function diffLines(
  oldText: string | null,
  newText: string,
  { context = 3 }: { context?: number } = {},
): DiffHunk[] {
  const a = splitLines(oldText),
    b = splitLines(newText);
  const keep = Number.isNaN(context) ? 3 : Math.max(0, Math.floor(context));
  let oldNo = 0,
    newNo = 0;
  const lines: DiffLine[] = alignLines(a, b).map((kind): DiffLine =>
    kind === "same"
      ? { kind, text: a[oldNo], oldNo: ++oldNo, newNo: ++newNo }
      : kind === "remove"
        ? { kind, text: a[oldNo], oldNo: ++oldNo }
        : { kind, text: b[newNo], newNo: ++newNo },
  );

  const hunks: DiffHunk[] = [];
  let i = 0;
  while (i < lines.length) {
    while (i < lines.length && lines[i].kind === "same") i++;
    if (i === lines.length) break;
    const start = Math.max(0, i - keep);
    // extend over every later change that is close enough for the two contexts to touch
    let end = i;
    for (let k = i; k < lines.length && k - end <= 2 * keep; k++) if (lines[k].kind !== "same") end = k + 1;
    const stop = Math.min(lines.length, end + keep);
    const part = lines.slice(start, stop);
    // the last old and new line before the hunk: where a side with no lines of its own is anchored
    const before = lines[start - 1];
    const oldBefore = before?.oldNo ?? 0,
      newBefore = before?.newNo ?? 0;
    const oldLines = part.filter((l) => l.kind !== "add").length,
      newLines = part.filter((l) => l.kind !== "remove").length;
    hunks.push({
      oldStart: oldLines ? oldBefore + 1 : oldBefore,
      oldLines,
      newStart: newLines ? newBefore + 1 : newBefore,
      newLines,
      lines: part,
    });
    i = stop;
  }
  return hunks;
}

/** Pure helper: how many lines a diff adds and removes. */
export function diffStat(hunks: DiffHunk[]): { added: number; removed: number } {
  let added = 0,
    removed = 0;
  for (const hunk of hunks)
    for (const line of hunk.lines) {
      if (line.kind === "add") added++;
      else if (line.kind === "remove") removed++;
    }
  return { added, removed };
}
