/**
 * A command menu for a text box: typing `/` at the start of the text or after a space lists the commands above the
 * box, narrowed as the reader types. The arrow keys move through it, Enter and Tab take one, Escape closes it and
 * keeps the text, and a click takes one too. What is here: the pure helpers (`commandToken`, `filterCommands`,
 * `applyCommand`), the list (`commandList`) and the attributes of the box (`commandBoxAttrs`), and the DOM controller
 * (`attachCommands`) that does the keyboard and reports what to draw. The box keeps focus throughout: the list is a
 * `listbox` the box points into with `aria-activedescendant`.
 */
import { cn } from "../cn";
import { h, type VNode } from "../vnode";
import { showMarks } from "./marks";

export interface SlashCommand {
  /** What `onCommand` reports. */
  id: string;
  /** What is typed after the "/": one word ("retry", "plan"). */
  label: string;
  /** One line on what it does. */
  detail?: string;
}

/* ── pure helpers ── */

/** The command being typed: where its "/" is, where its word ends, and what has been typed after the "/". */
export interface CommandToken {
  /** The index of the "/". */
  start: number;
  /** The index just past the word the caret is in (what a chosen command replaces). */
  end: number;
  /** What stands between the "/" and the caret. */
  query: string;
}

const SPACE = /\s/;

/**
 * Pure helper: the command being typed at the caret, or null. It is a "/" at the start of the text or after
 * whitespace, with no whitespace between it and the caret. "a/b" and "https://…" are not commands; "/re" and
 * "run /re" are.
 */
export function commandToken(text: string, caret: number): CommandToken | null {
  if (typeof text !== "string") return null;
  const at = Math.min(Math.max(0, Number.isFinite(caret) ? Math.trunc(caret) : text.length), text.length);
  let start = at - 1;
  while (start >= 0 && text[start] !== "/" && !SPACE.test(text[start])) start--;
  if (start < 0 || text[start] !== "/") return null;
  if (start > 0 && !SPACE.test(text[start - 1])) return null;
  let end = at;
  while (end < text.length && !SPACE.test(text[end])) end++;
  return { start, end, query: text.slice(start + 1, at) };
}

/** Whether a value can be listed: an id and a label that are text. */
const listable = (command: unknown): command is SlashCommand =>
  typeof command === "object" &&
  command !== null &&
  typeof (command as SlashCommand).id === "string" &&
  typeof (command as SlashCommand).label === "string" &&
  (command as SlashCommand).label.trim() !== "";

/**
 * Pure helper: the commands that match what was typed, case aside: those whose label starts with it first, then
 * those that contain it, each in the order given. Nothing typed: all of them. An id is listed once.
 */
export function filterCommands(commands: readonly SlashCommand[], query: string): SlashCommand[] {
  const all = Array.isArray(commands) ? commands.filter(listable) : [];
  const q = typeof query === "string" ? query.toLowerCase() : "";
  const starts = all.filter((c) => c.label.toLowerCase().startsWith(q));
  const contains = all.filter((c) => !c.label.toLowerCase().startsWith(q) && c.label.toLowerCase().includes(q));
  const seen = new Set<string>();
  const listed: SlashCommand[] = [];
  for (const command of [...starts, ...contains]) {
    if (seen.has(command.id)) continue;
    seen.add(command.id);
    listed.push(command);
  }
  return listed;
}

/**
 * Pure helper: the text once a command is taken: the word that was being typed becomes `/label` and a space, and
 * the caret stands after the space. A space that was there already is used, not doubled.
 */
export function applyCommand(text: string, token: CommandToken, label: string): { text: string; caret: number } {
  const word = `/${label}`;
  const rest = text.slice(token.end);
  const spaced = rest.startsWith(" ") ? rest : ` ${rest}`;
  const next = text.slice(0, token.start) + word + spaced;
  return { text: next, caret: token.start + word.length + 1 };
}

/* ── what is drawn ── */

/** What the menu shows now: the controller's report, which a shell keeps and draws with `commandList`. */
export interface CommandMenu {
  open: boolean;
  /** The commands listed, in order. */
  matches: SlashCommand[];
  /** The index of the one Enter would take. */
  active: number;
}

/** A menu that is not open. */
export const COMMANDS_CLOSED: CommandMenu = { open: false, matches: [], active: 0 };

/** The id of option `n` of the list with this id. */
export const commandOptionId = (listId: string, n: number) => `${listId}-${n}`;

/**
 * The attributes of the text box: it lists as you type (`aria-autocomplete`), opens a listbox (`aria-haspopup`),
 * and while the list is open points at it and at the option Enter would take. Spread them on the `<textarea>`.
 * A text area has the role `textbox`, which takes neither the role `combobox` nor `aria-expanded`: the list
 * being there (`aria-controls`) and the count said in `commandList`'s status are what tell that it is open.
 */
export function commandBoxAttrs(menu: CommandMenu, listId: string): Record<string, string | undefined> {
  const open = menu.open && menu.matches.length > 0;
  return {
    "aria-autocomplete": "list",
    "aria-haspopup": "listbox",
    "aria-controls": open ? listId : undefined,
    "aria-activedescendant": open ? commandOptionId(listId, menu.active) : undefined,
  };
}

export interface CommandListProps {
  /** The id of the listbox: unique in the page (React `useId()`, Svelte `$props.id()`), the one given to `attachCommands`. */
  id: string;
  menu: CommandMenu;
  /** The list's accessible name. Default "Commands". */
  label?: string;
  class?: string;
}

/** Classes for the list and the box it stands over. */
export const COMMANDS = {
  /** Around the text box and the list: the list is placed against it. */
  anchor: "relative min-w-0",
  list: "absolute bottom-full left-0 z-30 mb-1 max-h-60 w-full max-w-[min(28rem,100%)] min-w-0 overflow-y-auto rounded-sm border border-edge bg-surface p-1 shadow-plate",
  /** The option Enter would take is drawn inverted, as a chosen segment is: the whole row changes, not only its colour. */
  option:
    "group flex min-w-0 cursor-default items-baseline gap-3 rounded-xs px-2 py-1.5 text-sm text-ink select-none hover:bg-sunk aria-selected:bg-ink aria-selected:text-surface",
  label: "num shrink-0",
  detail: "min-w-0 truncate text-xs text-ink-2 group-aria-selected:text-surface",
};

/**
 * The list of commands, above the box, and a status line for screen readers ("3 commands"). Render it always, next
 * to the text box and inside `COMMANDS.anchor`: while the menu is closed it is the status alone, so the status is in
 * the page before it speaks. Options carry `data-command` (the command's id): a press on one takes it.
 */
export function commandList({ id, menu, label = "Commands", class: className }: CommandListProps): VNode {
  const open = menu.open && menu.matches.length > 0;
  const count = menu.matches.length;
  return h(
    "div",
    { "data-part": "commands", class: "contents" },
    h(
      "span",
      { key: "status", role: "status", class: "sr-only" },
      open ? `${count} ${count === 1 ? "command" : "commands"}` : "",
    ),
    open &&
      h(
        "ul",
        {
          key: "list",
          id,
          role: "listbox",
          "aria-label": label,
          "data-part": "list",
          class: cn(COMMANDS.list, className),
        },
        menu.matches.map((command, n) =>
          h(
            "li",
            {
              key: `${n}:${command.id}`,
              id: commandOptionId(id, n),
              role: "option",
              "aria-selected": n === menu.active ? "true" : "false",
              "data-command": command.id,
              class: COMMANDS.option,
            },
            h("span", { key: "label", "data-part": "label", class: COMMANDS.label }, `/${showMarks(command.label)}`),
            typeof command.detail === "string" &&
              command.detail.trim() !== "" &&
              h("span", { key: "detail", "data-part": "detail", class: COMMANDS.detail }, showMarks(command.detail)),
          ),
        ),
      ),
  );
}

/* ── the controller ── */

export interface CommandHandlers {
  /** The commands offered now. Read when something happens, so it may change. */
  commands(): readonly SlashCommand[];
  /** The id of the list (`commandList`'s `id`): a press inside it takes the option pressed. */
  listId: string;
  /** What to draw: keep it and render `commandList` and `commandBoxAttrs` from it. Told only when it changes. */
  onMenu(menu: CommandMenu): void;
  /** A command was taken: its word is in the box already. */
  onCommand?(id: string): void;
}

/** Writes a text as typing writes it, so a framework that watches the value hears of it. */
function typeText(textarea: HTMLTextAreaElement, text: string, caret: number): void {
  const own = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value");
  if (own?.set) own.set.call(textarea, text);
  else textarea.value = text;
  textarea.setSelectionRange(caret, caret);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

const sameMenu = (a: CommandMenu, b: CommandMenu) =>
  a.open === b.open &&
  a.active === b.active &&
  a.matches.length === b.matches.length &&
  a.matches.every((command, n) => command === b.matches[n]);

/**
 * Make a text box offer commands. While a command is being typed (`commandToken` at the caret) and some match
 * (`filterCommands`), the menu is open: ArrowDown and ArrowUp move through it (and wrap), Enter and Tab take the
 * option, Escape closes it and leaves the text as it is (it opens again when the reader types). Taking one writes
 * `/label ` in place of the word (`applyCommand`), as typing would, and calls `onCommand(id)`. A press on an option
 * takes it without taking focus from the box. While the menu is open these keys are the menu's alone: Enter does not
 * also send, nor Escape close a dialog around it. Attach it before anything else that listens for Enter on the box
 * (a composer): such a listener should leave a key whose default was prevented.
 *
 * Handlers are read when something happens, so the object may change. Returns a cleanup function.
 */
export function attachCommands(textarea: HTMLTextAreaElement, on: CommandHandlers): () => void {
  const doc = textarea.ownerDocument;
  let menu: CommandMenu = COMMANDS_CLOSED;
  /** Where a "/" was dismissed with Escape: it stays closed for that one until the reader types. */
  let dismissed: number | null = null;

  const tell = (next: CommandMenu) => {
    if (sameMenu(menu, next)) return;
    menu = next;
    on.onMenu(next);
  };
  const close = () => tell(COMMANDS_CLOSED);

  /** What the box says now: the menu that goes with the text and the caret. */
  const look = () => {
    if (doc.activeElement !== textarea) return close();
    const token = commandToken(textarea.value, textarea.selectionEnd);
    if (!token || token.start === dismissed || textarea.selectionStart !== textarea.selectionEnd) return close();
    const matches = filterCommands(on.commands(), token.query);
    if (matches.length === 0) return close();
    // the option Enter would take stays the same one while it is still listed
    const was = menu.open ? menu.matches[menu.active] : undefined;
    const kept = was ? matches.findIndex((command) => command.id === was.id) : -1;
    tell({ open: true, matches, active: kept >= 0 ? kept : 0 });
  };

  const take = (n: number) => {
    const command = menu.matches[n];
    const token = commandToken(textarea.value, textarea.selectionEnd);
    if (!command || !token) return close();
    const next = applyCommand(textarea.value, token, command.label);
    dismissed = null;
    close();
    // written as typing writes it: whoever holds the text hears of it, and the menu looks again (and stays shut)
    typeText(textarea, next.text, next.caret);
    on.onCommand?.(command.id);
  };

  const keydown = (e: KeyboardEvent) => {
    if (!menu.open || e.isComposing || e.keyCode === 229) return;
    const count = menu.matches.length;
    let handled = true;
    if (e.key === "ArrowDown") tell({ ...menu, active: (menu.active + 1) % count });
    else if (e.key === "ArrowUp") tell({ ...menu, active: (menu.active - 1 + count) % count });
    else if ((e.key === "Enter" && !e.shiftKey && !e.altKey) || (e.key === "Tab" && !e.shiftKey)) {
      if (!e.repeat) take(menu.active);
    } else if (e.key === "Escape") {
      dismissed = commandToken(textarea.value, textarea.selectionEnd)?.start ?? null;
      close();
    } else handled = false;
    if (!handled) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const input = () => {
    dismissed = null;
    look();
  };
  // the caret moved without typing: a click in the text, Home, the arrows sideways
  const keyup = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") look();
  };
  const blur = () => close();

  const option = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>(`[data-command]`) : null);
  const inList = (el: Element) => {
    const list = doc.getElementById(on.listId);
    return list !== null && list.contains(el);
  };
  // a press on the list must not take focus from the box: the box is what the reader is writing in
  const mousedown = (e: MouseEvent) => {
    const found = option(e);
    if (found && inList(found)) e.preventDefault();
  };
  const click = (e: MouseEvent) => {
    const found = option(e);
    if (!found || !inList(found) || !menu.open) return;
    const n = [...found.parentElement!.children].indexOf(found);
    if (n >= 0) take(n);
  };

  textarea.addEventListener("keydown", keydown);
  textarea.addEventListener("input", input);
  textarea.addEventListener("keyup", keyup);
  textarea.addEventListener("click", look);
  textarea.addEventListener("focus", look);
  textarea.addEventListener("blur", blur);
  doc.addEventListener("mousedown", mousedown);
  doc.addEventListener("click", click);
  return () => {
    textarea.removeEventListener("keydown", keydown);
    textarea.removeEventListener("input", input);
    textarea.removeEventListener("keyup", keyup);
    textarea.removeEventListener("click", look);
    textarea.removeEventListener("focus", look);
    textarea.removeEventListener("blur", blur);
    doc.removeEventListener("mousedown", mousedown);
    doc.removeEventListener("click", click);
  };
}
