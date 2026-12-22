"use client";

import { useCallback, useEffect, useId, useRef, useState, type ComponentProps } from "react";
import {
  attachCommands,
  commandBoxAttrs,
  commandList,
  COMMANDS,
  COMMANDS_CLOSED,
  type SlashCommand,
} from "../core/ui/commands";
import { textareaClass, type TextareaOptions } from "../core/ui/field";
import { render, type ReactProps } from "./view";

export type TextareaProps = ReactProps<TextareaOptions> &
  ComponentProps<"textarea"> & {
    /** Commands offered when the reader types "/" at the start or after a space: a list above the box. */
    commands?: SlashCommand[];
    /** A command was taken from the list: its `/label ` is in the box already. */
    onCommand?: (id: string) => void;
  };
/**
 * A native `<textarea>`. With `autosize` it starts one line tall and grows with its text. With `commands`, typing "/"
 * lists them above the box: the arrow keys move, Enter or Tab takes one, Escape closes the list and keeps the text.
 */
export function Textarea({ invalid, autosize, rows, className, commands, onCommand, ref, ...props }: TextareaProps) {
  const listId = `${useId()}-commands`;
  const box = useRef<HTMLTextAreaElement | null>(null);
  const [menu, setMenu] = useState(COMMANDS_CLOSED);
  const offered = commands !== undefined;
  // The controller reads these when something happens, so it is attached once while there are commands.
  const latest = useRef({ commands, onCommand });
  latest.current = { commands, onCommand };
  useEffect(() => {
    if (!offered || !box.current) return;
    const off = attachCommands(box.current, {
      commands: () => latest.current.commands ?? [],
      listId,
      onMenu: setMenu,
      onCommand: (id) => latest.current.onCommand?.(id),
    });
    return () => {
      off();
      setMenu(COMMANDS_CLOSED);
    };
  }, [offered, listId]);
  const setRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      box.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );
  const field = (
    <textarea
      {...props}
      {...(offered && commandBoxAttrs(menu, listId))}
      ref={setRef}
      // one row is where an autosize text area starts; a `rows` passed on as `undefined` must not undo that
      rows={rows ?? (autosize ? 1 : undefined)}
      aria-invalid={invalid ? true : props["aria-invalid"]}
      className={textareaClass({ invalid, autosize, class: className })}
    />
  );
  if (!offered) return field;
  return (
    <div className={COMMANDS.anchor}>
      {render(commandList({ id: listId, menu }))}
      {field}
    </div>
  );
}
