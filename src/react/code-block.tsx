"use client";

import { useEffect, useRef } from "react";
import { attachCopy, codeBlock, type CodeBlockOptions } from "../core/ui/code-block";
import { render, type ReactProps } from "./view";

export type CodeBlockProps = ReactProps<CodeBlockOptions>;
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
