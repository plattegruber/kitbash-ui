// The Kitbash example: one simulated software factory, seen five ways. Each tab is its own address (#chat,
// #review/418), and all of them read one state and send actions to it. The library does the drawing; this file is
// the frame: the top bar, the tabs, the clock that runs the simulation, and the foreman behind the chat.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { cn, createTheme, createToaster, openQuestions } from "@/core";
import { AppFrame, Badge, Meter, StatusLamp, Switch, Toaster, useChat, useTheme } from "@/react";
import { createForeman } from "./foreman";
import { agents, capped, initialState, LIMITS, lineStatus, waitingOnYou } from "./sim";
import { money, reduce, TICK_MS, type Action } from "./state";
import { ChatTab } from "./tabs/chat";
import { ControlRoom } from "./tabs/control-room";
import { Projects } from "./tabs/projects";
import { Review } from "./tabs/review";
import { Settings } from "./tabs/settings";
import { href, TABS, type TabId, type TabProps } from "./tabs/tab";

const theme = createTheme({ storageKey: "kitbash.example.theme" });
const toaster = createToaster();
// `?pace=0` plays the foreman's script without pauses (the accessibility audit uses it); 1 is reading speed.
const PACE = Number(new URLSearchParams(location.search).get("pace") ?? 1) || 0;

/**
 * The tab and the rest of the address: `#review/418` is the Review tab with pull request 418 open, and
 * `#control-room/order/418` the control room inspecting it. An address the tab does not know lands on the tab.
 */
function readHash(): { tab: TabId; arg?: string } {
  const [tab, ...rest] = decodeURIComponent(location.hash.slice(1)).split("/");
  const known = TABS.find((t) => t.id === tab);
  return { tab: known ? known.id : "control-room", arg: known ? rest.join("/") || undefined : undefined };
}

function useRoute() {
  const [route, setRoute] = useState(readHash);
  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export function App() {
  const [sim, dispatch] = useReducer(reduce, undefined, initialState);
  const { tab, arg } = useRoute();
  const dark = useTheme(theme).theme === "dark";
  const latest = useRef(sim);
  latest.current = sim;

  const foreman = useMemo(
    () =>
      createForeman(
        () => latest.current,
        {
          approve: (n) => dispatch({ type: "approve", n }),
          back: (n, note) => dispatch({ type: "back", n, note }),
          file: (task) => dispatch({ type: "file", task }),
          run: (on) => dispatch({ type: "run", on }),
        },
        PACE,
      ),
    [],
  );
  const chat = useChat(foreman.store);
  const asking = openQuestions(chat).length;

  // the foreman's earlier turns, then, a little later, a pull request it wants a decision on
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void foreman.runner.replay();
    window.setTimeout(foreman.ping, 5000 * PACE);
  }, [foreman]);

  useEffect(() => {
    const t = window.setInterval(() => dispatch({ type: "tick" }), TICK_MS);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    const name = TABS.find((t) => t.id === tab)!.label;
    document.title = `${name} · Kitbash example`;
  }, [tab]);

  const act = (a: Action) => dispatch(a);
  /** The reader settled a pull request outside the chat: a question the foreman holds about it is taken back. */
  const decide = (n: number, verdict: "pass" | "rework", note?: string) => {
    const o = sim.orders.find((x) => x.n === n);
    if (!o || o.stage !== "review") return;
    if (verdict === "pass") {
      dispatch({ type: "approve", n });
      toaster.push({ title: `Merged #${n} into ${o.task.repo}`, detail: o.task.title, status: "done" });
    } else {
      dispatch({ type: "back", n, note });
      toaster.push({
        title: `Sent #${n} back to build`,
        detail: note ? `Note for the builders: “${note}”` : "The builders pick it up next.",
        status: "queued",
      });
    }
    foreman.settled(n);
  };

  const line = lineStatus(sim);
  const queue = waitingOnYou(sim);
  const props: TabProps = { sim, act, decide, arg, toaster, foreman, chat };
  const counts: Partial<Record<TabId, number>> = { chat: asking, review: queue.length };
  const crew = agents(sim);
  const working = crew.filter((a) => a.status === "running").length;
  const held = sim.orders.find((o) => o.status === "blocked");
  // the lamp says why the line is not running, in the words the control room's table uses
  const lineLabel: string | undefined = capped(sim)
    ? "Stopped: budget reached"
    : !sim.running
      ? "Paused"
      : queue.length >= (LIMITS.review ?? 5)
        ? "Held: review full"
        : held
          ? `Held: #${held.n} waits for room`
          : undefined;

  const body: Record<TabId, ReactNode> = {
    "control-room": <ControlRoom {...props} />,
    chat: <ChatTab {...props} />,
    review: <Review {...props} />,
    projects: <Projects {...props} />,
    settings: <Settings {...props} />,
  };

  // The toaster sits beside the frame, not in it: in a fill frame every child of the content region is a grid cell.
  return (
    <>
      <AppFrame
        scroll={tab === "settings"}
        bar={
          // one row from 1024px; narrower, the sections take a row of their own under the title
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
            <a
              href={href("control-room")}
              className="flex min-w-0 items-center gap-2.5 py-2 outline-none focus-visible:focus-ring"
            >
              <Mark />
              <span className="flex min-w-0 flex-col leading-tight">
                <h1 className="label text-sm font-bold tracking-[0.16em] whitespace-nowrap">Kitbash example</h1>
                <span className="hidden truncate text-xs text-ink-3 sm:block">A simulated software factory</span>
              </span>
            </a>
            <span className="flex items-center gap-2 max-sm:hidden">
              <StatusLamp status={line} label={lineLabel} />
              <span className="num text-xs whitespace-nowrap text-ink-3">
                {working}/{crew.length} working
              </span>
            </span>
            <nav
              aria-label="Sections"
              className="relative order-last -mx-4 flex basis-full gap-1 overflow-x-auto border-t border-line px-3 [scrollbar-width:none] lg:order-none lg:mx-0 lg:basis-auto lg:border-t-0 lg:px-2"
            >
              {TABS.map((t) => (
                <NavLink key={t.id} href={href(t.id)} current={t.id === tab} count={counts[t.id]}>
                  {t.label}
                </NavLink>
              ))}
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-4 py-2">
              <Meter
                className="hidden w-36 xl:block"
                size="sm"
                label="Today"
                value={Math.min(1, sim.spend / sim.budget)}
                valueLabel={`${money(sim.spend)} / $${sim.budget}`}
                tone={sim.spend / sim.budget > 0.85 ? "warn" : "info"}
                active={line === "running"}
              />
              <Switch checked={sim.running} onChange={(on) => dispatch({ type: "run", on })}>
                <span className="label">Run</span>
              </Switch>
              <Switch checked={dark} onChange={(on) => theme.set(on ? "dark" : "light")}>
                <span className="label">Night</span>
              </Switch>
            </div>
          </div>
        }
      >
        {body[tab]}
      </AppFrame>
      <Toaster toaster={toaster} />
    </>
  );
}

function NavLink({
  href: to,
  current,
  count,
  children,
}: {
  href: string;
  current: boolean;
  count?: number;
  children: ReactNode;
}) {
  return (
    <a
      href={to}
      aria-current={current ? "page" : undefined}
      className={cn(
        "label flex shrink-0 items-center gap-1.5 border-b-2 px-2 py-2.5 whitespace-nowrap outline-none transition-colors focus-visible:focus-ring",
        current ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink",
      )}
    >
      {children}
      {count ? (
        <Badge variant="solid" tone="warn">
          <span className="sr-only">, </span>
          {count}
          <span className="sr-only"> waiting on you</span>
        </Badge>
      ) : null}
    </a>
  );
}

/** The mark: a little saw-tooth roof, one bay lit. */
function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-7 shrink-0" aria-hidden>
      <path
        d="M3 21V10l5-4v4l5-4v4l5-4v15Z"
        fill="var(--color-surface)"
        stroke="var(--color-ink)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M18 6V2h3v19" fill="none" stroke="var(--color-ink)" strokeWidth="1.5" />
      <path d="M7 21v-5h4v5" fill="var(--color-signal)" stroke="var(--color-ink)" strokeWidth="1.5" />
    </svg>
  );
}
