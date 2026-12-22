"use client";

import { cloneElement, useCallback, useRef, type ReactElement, type RefCallback } from "react";
import { attachLinks, type LinkHandlers } from "../core/ui/external-link";
import {
  attachCodeActions,
  markdown,
  type CodeActionHandlers,
  type MarkdownProps as CoreMarkdownProps,
} from "../core/ui/markdown";
import { render, type ReactProps } from "./view";

/** With `onOpen`, the app opens the text's links itself (`attachLinks`): no click handler at the document is needed. */
export type MarkdownProps = ReactProps<CoreMarkdownProps> & LinkHandlers;
export function Markdown({ className, onOpen, ...p }: MarkdownProps) {
  // the controllers read these when something is clicked, so they are attached once per element
  const on = useRef<LinkHandlers & CodeActionHandlers>({ text: "" }).current;
  const { text, schemes, live, codeActions } = p;
  Object.assign(on, { onOpen, text, schemes, live, codeActions });
  const attach = useCallback<RefCallback<Element>>(
    (el) => {
      if (!el) return;
      const stop = [attachLinks(el, on), attachCodeActions(el, on)];
      return () => stop.forEach((fn) => fn());
    },
    [on],
  );
  return cloneElement(render(markdown({ ...p, class: className })) as ReactElement<{ ref?: RefCallback<Element> }>, {
    ref: attach,
  });
}
