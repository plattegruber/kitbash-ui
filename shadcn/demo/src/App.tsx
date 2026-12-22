import * as React from "react"
import { MoonIcon, RotateCcwIcon, SunIcon } from "lucide-react"

import lookCss from "@/lib/kitbash/look.css?inline"
import { AgentChat, useAgentChat } from "@/components/ui/agent-chat"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Critter } from "@/components/ui/critter"
import { CycleStrip } from "@/components/ui/cycle-strip"
import {
  FactoryFloor,
  type FloorItem,
  type FloorStation,
} from "@/components/ui/factory-floor"
import { FlowRibbon } from "@/components/ui/flow-ribbon"
import { Label } from "@/components/ui/label"
import { RunTape, type Run } from "@/components/ui/run-tape"
import { STATUS_META, StatusIcon, type Status } from "@/components/ui/status-icon"
import { Switch } from "@/components/ui/switch"
import { TaskGraph } from "@/components/ui/task-graph"
import { createChatSim } from "./agent-sim"

const query = new URLSearchParams(location.search)
const sim = createChatSim({ pace: Number(query.get("pace") ?? 1) })

const LINE = ["intake", "spec", "build", "test", "ship"] as const
const START: Record<string, number> = {
  "PR-214": 3,
  "PR-215": 2,
  "PR-216": 1,
  "PR-217": 0,
}
const RUNS: Run[] = Array.from({ length: 44 }, (_, i) => ({
  id: `run-${i}`,
  label: `#${1180 + i}`,
  status:
    i === 43
      ? "running"
      : [6, 17, 18, 31].includes(i)
        ? "failed"
        : [11, 26].includes(i)
          ? "blocked"
          : "done",
  duration: 140 + ((i * 67) % 190) + (i % 7 === 0 ? 120 : 0),
}))
const CYCLES = Array.from(
  { length: 90 },
  (_, i) => 260 + ((i * 137) % 420) + (i % 9 === 0 ? 540 : 0)
)
const CREW: { name: string; status: Status; pose?: string; doing: string }[] = [
  { name: "planner-01", status: "running", pose: "think", doing: "Splitting up the billing epic" },
  { name: "builder-04", status: "running", pose: "edit", doing: "Editing src/webhooks/send.ts" },
  { name: "tester-02", status: "failed", doing: "2 tests failing on PR-215" },
  { name: "reviewer-01", status: "blocked", pose: "ask", doing: "Wants a decision on the schema" },
  { name: "shipper-03", status: "idle", doing: "Nothing to deploy" },
]

/** The Kitbash look, switched on and off here by adding its stylesheet to the page. An app just imports it. */
function useLook(on: boolean) {
  React.useLayoutEffect(() => {
    if (!on) return
    const style = document.createElement("style")
    style.textContent = lookCss
    document.head.append(style)
    return () => style.remove()
  }, [on])
}

function Floor() {
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    if (query.has("still")) return
    const timer = setInterval(() => setTick((t) => t + 1), 4500)
    return () => clearInterval(timer)
  }, [])

  const items: FloorItem[] = Object.entries(START).map(([id, at], i) => {
    // one crate moves on each tick, in turn
    const moves = Math.floor((tick + i) / 4)
    const place = (at + moves) % LINE.length
    return {
      // a crate that comes round again is new work
      id: `${id.slice(0, 3)}${Number(id.slice(3)) + 4 * Math.floor((at + moves) / LINE.length)}`,
      at: LINE[place],
      status: place === 0 ? "queued" : place === 4 ? "done" : "running",
    }
  })
  const busy = (id: string): Status =>
    items.some((item) => item.at === id) ? "running" : "idle"
  const stations: FloorStation[] = [
    { id: "intake", label: "Intake", status: "done", variant: "dock" },
    { id: "spec", label: "Spec", status: busy("spec"), variant: "arm" },
    { id: "build", label: "Build", status: busy("build"), variant: "press", load: 0.83 },
    { id: "test", label: "Test", status: busy("test"), variant: "scanner", load: 0.71 },
    { id: "ship", label: "Ship", status: "idle", variant: "dock" },
  ]
  return (
    <FactoryFloor
      stations={stations}
      items={items}
      layout="line"
      rovers={1}
      fit
      unit={26}
    />
  )
}

export default function App() {
  const [dark, setDark] = React.useState(query.has("dark"))
  const [look, setLook] = React.useState(query.has("look"))
  const state = useAgentChat(sim.chat)
  useLook(look)
  React.useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
    document.documentElement.style.colorScheme = dark ? "dark" : "light"
  }, [dark])
  React.useEffect(() => {
    void sim.restart()
    return () => sim.dispose()
  }, [])

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-tight">Dev factory</h1>
          <p className="text-sm text-muted-foreground">
            A stock shadcn/ui app with the Kitbash components added.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Switch id="look" checked={look} onCheckedChange={setLook} />
          <Label htmlFor="look">Kitbash look</Label>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label={dark ? "Use the light theme" : "Use the dark theme"}
          onClick={() => setDark(!dark)}
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </Button>
        <Button>New work order</Button>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Production line</CardTitle>
            <CardDescription>Pull requests, from intake to ship</CardDescription>
            <CardAction>
              <Badge variant="outline">
                <StatusIcon status="running" label="" />
                Running
              </Badge>
            </CardAction>
          </CardHeader>
          <CardContent>
            <Floor />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Crew</CardTitle>
            <CardDescription>Five agents on shift</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {CREW.map((agent) => (
              <div key={agent.name} className="flex items-center gap-3">
                <Critter
                  name={agent.name}
                  status={agent.status}
                  pose={agent.pose}
                  size="lg"
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {agent.name}
                    <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                      <StatusIcon status={agent.status} label="" />
                      {STATUS_META[agent.status].label}
                    </span>
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {agent.doing}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>{state.title ?? "New session"}</CardTitle>
            <CardDescription>
              builder-04, a scripted agent speaking the Agent Client Protocol
            </CardDescription>
            <CardAction>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void sim.restart()}
              >
                <RotateCcwIcon />
                Replay
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            <AgentChat
              state={state}
              name="builder-04"
              onSend={(text) => void sim.link.send(text)}
              onStop={sim.link.stop}
              onAnswer={sim.chat.answer}
              className="h-[640px]"
            />
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Recent runs</CardTitle>
              <CardDescription>4 of 44 failed</CardDescription>
            </CardHeader>
            <CardContent>
              <RunTape label="Recent runs" runs={RUNS} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>What blocks what</CardTitle>
            </CardHeader>
            <CardContent>
              <TaskGraph
                label="Work on webhook retries"
                nodes={[
                  { id: "schema", label: "Schema", status: "done", detail: "6m" },
                  { id: "retry", label: "Retries", status: "running", detail: "builder-04", after: ["schema"] },
                  { id: "ui", label: "Log page", status: "blocked", detail: "needs you", after: ["schema"] },
                  { id: "ship", label: "Deploy", status: "queued", after: ["retry", "ui"] },
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Where work falls out</CardTitle>
            </CardHeader>
            <CardContent>
              <FlowRibbon
                label="Pull requests by stage, last 30 days"
                height={170}
                stages={[
                  { id: "opened", label: "Opened", count: 412 },
                  { id: "tests", label: "Tests", count: 341 },
                  { id: "review", label: "Review", count: 298 },
                  { id: "merged", label: "Merged", count: 281 },
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Time to merge</CardTitle>
            </CardHeader>
            <CardContent>
              <CycleStrip label="Time to merge" values={CYCLES} limit={900} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
