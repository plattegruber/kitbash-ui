"use client";

import { useEffect, useRef } from "react";
import { attachFollow } from "../core/ui/follow";
import { logStreamClass, logStreamLines, type LogStreamProps as CoreLogStreamProps } from "../core/ui/log-stream";
import { render, type ReactProps } from "./view";

export type LogStreamProps = ReactProps<CoreLogStreamProps>;
export function LogStream({ lines, live, className }: LogStreamProps) {
  const ref = useRef<HTMLDivElement>(null);
  // follows new output only while the reader is at the bottom
  useEffect(() => attachFollow(ref.current!), []);
  return (
    <div ref={ref} role="log" aria-live="polite" tabIndex={0} className={logStreamClass(className)}>
      {render(logStreamLines({ lines, live }))}
    </div>
  );
}
