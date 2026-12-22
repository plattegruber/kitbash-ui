// How wide the window is, for the few choices CSS alone cannot make: which columns a table shows, where the yard
// stands, whether the inspector is a side panel or a sheet. The breakpoints are Tailwind's.
import { useEffect, useState } from "react";

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    change();
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, [query]);
  return on;
}

/** `2xl` ≥ 96rem (1536 px), `xl` ≥ 80rem, `lg` ≥ 64rem, else `sm`. */
export type Width = "2xl" | "xl" | "lg" | "sm";

export function useWidth(): Width {
  const xxl = useMedia("(min-width: 96rem)");
  const xl = useMedia("(min-width: 80rem)");
  const lg = useMedia("(min-width: 64rem)");
  return xxl ? "2xl" : xl ? "xl" : lg ? "lg" : "sm";
}
