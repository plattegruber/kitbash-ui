"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  attachComposer,
  attachComposerButton,
  CHAT_COMPOSER,
  composerEnterKey,
  composerHint,
  composerState,
  isAppleKeyboard,
  isCoarsePointer,
  restoredDraft,
  sendComposer,
  setComposerText,
  writeComposerText,
  type ComposerStateOptions,
  type ComposerSubmitOn,
} from "../core/chat/chat-composer";
import { cn } from "../core/cn";
import {
  attachCommands,
  commandBoxAttrs,
  commandList,
  COMMANDS,
  COMMANDS_CLOSED,
  type SlashCommand,
} from "../core/ui/commands";
import { icon } from "../core/ui/icon";
import { InputGroup } from "./input-group";
import { render } from "./view";

type Owned = "value" | "defaultValue" | "onChange" | "onSubmit" | "rows" | "children" | "aria-label";
export interface ChatComposerProps extends ComposerStateOptions, Omit<ComponentProps<"textarea">, Owned> {
  /**
   * The text, when you hold it yourself: then `onChange` is how it changes. Change it and the box shows it, with the
   * caret kept where it was while the reader is in the box. Leave it out and the box holds it.
   */
  value?: string;
  /** The text the box starts with, when it holds the text itself. */
  defaultValue?: string;
  /** Called with the text when the reader changes it, and with "" once it has been sent. */
  onChange?: (text: string) => void;
  /** Send this text (never blank). Return `false`, or a promise that rejects or resolves to `false`: not sent, the text stays or comes back. */
  onSubmit: (text: string) => unknown;
  /** The reader pressed Stop while a turn runs. */
  onStop?: () => void;
  /** The accessible name of the box. */
  label: string;
  /** Which key sends. Default `auto`: Enter, except where the pointer is a finger. */
  submitOn?: ComposerSubmitOn;
  /** Shown inside the frame before the text: an attach button, a mode menu (`side="top"`). */
  start?: ReactNode;
  /** Shown inside the frame after the text. */
  end?: ReactNode;
  /** The line under the box, in the app's own words while it owns the state ("Recording · 0:12"). Leave it out: which key sends. */
  hint?: string;
  /** Commands offered when the reader types "/" at the start or after a space: a list above the box. Enter then takes one, and does not send. */
  commands?: SlashCommand[];
  /** A command was taken from the list: its `/label ` is in the box already. */
  onCommand?: (id: string) => void;
}
/**
 * The box a reader writes to the agent in, and the one button beside it: Send while the agent is idle, Stop while a
 * turn runs (the same button, so focus stays on it). Enter sends and Shift+Enter adds a line; the line under the box
 * says so. While a turn runs the text can still be written and is kept; without `onStop` the button stays Send and
 * waits for the turn to end. `disabled` is for a chat with no session.
 * Everything else a `<textarea>` takes goes to the text area, and `ref` is the text area; `className` is the root's.
 */
export function ChatComposer({
  value,
  defaultValue,
  onChange,
  onSubmit,
  onStop,
  turn,
  questions,
  label,
  disabled,
  submitOn,
  start,
  end,
  hint,
  commands,
  onCommand,
  className,
  ref,
  ...props
}: ChatComposerProps) {
  const id = useId();
  const listId = `${id}-commands`;
  const [menu, setMenu] = useState(COMMANDS_CLOSED);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const now = composerState({ turn, questions, stop: onStop !== undefined });
  const offered = commands !== undefined;
  // what the pointer and the keyboard are is only known in the page
  const [coarse, setCoarse] = useState(false);
  const [apple, setApple] = useState(false);
  useEffect(() => {
    setCoarse(isCoarsePointer());
    setApple(isAppleKeyboard());
  }, []);

  // The controllers read these when a key or the button is pressed, so they are attached once.
  const latest = useRef({ now, onSubmit, onStop, submitOn, commands, onCommand });
  latest.current = { now, onSubmit, onStop, submitOn, commands, onCommand };
  useEffect(() => {
    const el = box.current!;
    // first, so an Enter that takes a command is the menu's and never also a send
    const offCommands = attachCommands(el, {
      commands: () => latest.current.commands ?? [],
      listId,
      onMenu: setMenu,
      onCommand: (picked) => latest.current.onCommand?.(picked),
    });
    // the text is the reader's: it is written the way typing writes it, so whoever holds it hears of the change
    const send = (text: string) =>
      sendComposer(text, (sent) => latest.current.onSubmit(sent), {
        clear: () => setComposerText(el, ""),
        restore: (sent) => setComposerText(el, restoredDraft(sent, el.value)),
      });
    const offKeys = attachComposer(el, {
      onSubmit: send,
      canSubmit: () => latest.current.now.submit,
      get submitOn() {
        return latest.current.submitOn;
      },
    });
    const offButton = attachComposerButton(button.current!, {
      action: () => latest.current.now.action,
      onSend: () => send(el.value),
      onStop: () => latest.current.onStop?.(),
    });
    return () => {
      offCommands();
      offKeys();
      offButton();
    };
  }, [listId]);
  // The text area is never React's to write: a text you hold is written here, so the caret stays where the reader
  // had it (React would put it at the end), and the box is sized again where the browser does not do it.
  const [initial] = useState(() => value ?? defaultValue);
  useLayoutEffect(() => {
    if (value !== undefined) writeComposerText(box.current!, value);
  }, [value]);

  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      box.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  return (
    <div className={CHAT_COMPOSER.root(cn(offered && COMMANDS.anchor, className))}>
      {offered && render(commandList({ id: listId, menu }))}
      <div className={CHAT_COMPOSER.row}>
        <InputGroup start={start} end={end} className={CHAT_COMPOSER.group}>
          <textarea
            {...props}
            {...(offered && commandBoxAttrs(menu, listId))}
            ref={setRef}
            rows={1}
            aria-label={label}
            aria-describedby={`${id}-hint`}
            enterKeyHint={composerEnterKey(submitOn, coarse)}
            disabled={disabled}
            defaultValue={initial}
            onChange={(e) => onChange?.(e.target.value)}
            className={CHAT_COMPOSER.control}
          />
        </InputGroup>
        <button
          ref={button}
          type="button"
          data-part="action"
          disabled={disabled}
          aria-disabled={now.disabled || undefined}
          className={CHAT_COMPOSER.action(now.variant)}
        >
          {render(icon({ name: now.icon }))}
          {now.label}
        </button>
      </div>
      <p id={`${id}-hint`} data-part="hint" className={CHAT_COMPOSER.hint}>
        {composerHint(submitOn, coarse, { submit: now.submit, apple, hint })}
      </p>
    </div>
  );
}
