// The front page: five ways one engineer might set up a personal software factory, and the dashboard version.
import { buttonClass } from "@/core";
import { Badge, Panel, Switch } from "@/react";
import { useTheme, type SetupMeta } from "./frame";

/** One line from each setup's foreman, to show the voice before you open it. */
const SAMPLE: Record<string, string> = {
  pocket: "PR 422 is ready: scale ingredients by servings. Merge? · Merge · Tonight",
  terminal: "› /merge 419   ✓ Squashed and merged pull request 419",
  studio: "Plan's on the right. Starting with scale(): grams round to 5, eggs up to whole ones.",
  crew: "smith-b · recipe-box fails one test on Node 24. Let smith-b fix it?",
  digest: "Good morning. Shipped 9 changes, spent $6.80 of $8. Four things need you.",
};

export function Gallery({ setups }: { setups: SetupMeta[] }) {
  const [dark, setDark] = useTheme();
  return (
    <div className="tx-grain min-h-dvh bg-paper text-ink">
      <header className="border-b border-ink">
        <div className="mx-auto flex min-h-12 max-w-6xl items-center gap-3 px-4">
          <span className="label text-sm font-bold tracking-[0.16em]">The Shed</span>
          <span className="text-xs text-ink-3">personal software factories</span>
          <Switch checked={dark} onChange={setDark} className="ml-auto">
            <span className="label">Night</span>
          </Switch>
        </div>
      </header>
      <main className="relative z-1 mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10">
        <div className="flex max-w-3xl flex-col gap-4">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">Five ways to talk to your foreman</h1>
          <p className="text-base leading-7 text-ink-2">
            A personal software factory is a small crew of agents working on one engineer's side projects. The foreman
            is the one you talk to: you ask, it plans, splits the work, and comes back when it needs a decision. Same
            crew, same repos, same foreman in every setup below. What changes is how its owner wants to be spoken to.
          </p>
          <p className="text-sm text-ink-3">
            Every page is a working mock-up: type to the foreman, answer its questions, open its changes. No agents, no
            repositories and no money are involved; the foreman follows a script.
          </p>
        </div>
        <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {setups.map((m) => (
            <li key={m.id} className="flex">
              <Panel
                level={2}
                code={m.code}
                title={m.title}
                fill
                className="w-full"
                footer={
                  <a
                    href={`#${m.id}`}
                    className={buttonClass({ variant: "secondary", size: "sm" })}
                    aria-label={`Open ${m.title}`}
                  >
                    Open {m.title} →
                  </a>
                }
              >
                <div className="flex h-full flex-col gap-3">
                  <p className="text-sm leading-6">
                    <span className="font-semibold">{m.who}</span> {m.why}
                  </p>
                  <p className="num mt-auto border-l-2 border-signal bg-sunk px-3 py-2 text-xs leading-5 text-ink-2">
                    {SAMPLE[m.id]}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {m.tags.map((t) => (
                      <Badge key={t}>{t}</Badge>
                    ))}
                  </div>
                </div>
              </Panel>
            </li>
          ))}
          <li className="flex">
            <Panel
              level={2}
              code="S-00"
              title="The dashboard"
              fill
              className="w-full"
              footer={
                <a href="./factory.html" className={buttonClass({ variant: "ghost", size: "sm" })}>
                  Open the dashboard →
                </a>
              }
            >
              <div className="flex h-full flex-col gap-3">
                <p className="text-sm leading-6">
                  <span className="font-semibold">For contrast: the factory as a control room.</span> The whole line on
                  an isometric floor, every station and agent at once, with the foreman in a side panel. Good for
                  watching; the setups above are for working.
                </p>
                <div className="mt-auto flex flex-wrap gap-1.5">
                  <Badge>floor</Badge>
                  <Badge>charts</Badge>
                  <Badge>everything at once</Badge>
                </div>
              </div>
            </Panel>
          </li>
        </ul>
      </main>
      <footer className="relative z-1 mx-auto flex max-w-6xl flex-wrap items-center gap-3 border-t border-line px-4 pt-3 pb-8">
        <span className="label text-ink-3">A demo: everything here is simulated.</span>
        <a
          className="label ml-auto text-ink-2 underline underline-offset-4"
          href={import.meta.env.DEV ? "/" : "./docs.html"}
        >
          Built with Kitbash →
        </a>
      </footer>
    </div>
  );
}
