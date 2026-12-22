"use client";

import { useEffect, useRef } from "react";
import { attachCopy, codeBlock, type CodeBlockProps as CoreCodeBlockProps } from "../core/ui/code-block";
import { render, type ReactProps } from "./view";

export type CodeBlockProps = ReactProps<CoreCodeBlockProps> & {
  /** Called with the text after the copy button put it on the clipboard. */
  onCopy?: (text: string) => void;
};
export function CodeBlock({ onCopy, className, ...p }: CodeBlockProps) {
  const ref = useRef<HTMLDivElement>(null);
  const handler = useRef(onCopy);
  handler.current = onCopy;
  useEffect(() => attachCopy(ref.current!, { onCopy: (text) => handler.current?.(text) }), []);
  return (
    <div ref={ref} className="contents">
      {render(codeBlock({ ...p, class: className }))}
    </div>
  );
}
