// What the add-on is made of. `files` are in src/; everything they import from `@/lib/kitbash/` is added by build.mjs.
import { readFileSync } from "node:fs";
import postcss from "postcss";

const kitbash = postcss.parse(readFileSync(new URL("../src/styles/kitbash.css", import.meta.url), "utf8"));

const toObject = (node) =>
  Object.fromEntries(
    node.nodes.flatMap((n) => {
      if (n.type === "decl") return [[n.prop, n.value]];
      if (n.type === "rule") return [[n.selector.replace(/\s+/g, " "), toObject(n)]];
      return [];
    }),
  );

/** The keyframes (and the rules beside them) of one kind of drawing, taken from Kitbash's own stylesheet. */
function motion(prefix, rules = []) {
  const css = {};
  kitbash.walkAtRules("keyframes", (at) => {
    if (at.params.startsWith(prefix)) css[`@keyframes ${at.params}`] = toObject(at);
  });
  kitbash.walkRules((rule) => {
    if (rules.includes(rule.selector)) css[rule.selector] = toObject(rule);
  });
  return css;
}
/** The drawing holds still, in the pose that means the same, for a reader who asked for less motion. */
const still = (selector) => ({
  "@media (prefers-reduced-motion: reduce)": {
    [`${selector} *`]: {
      "animation-duration": "0.001ms !important",
      "animation-iteration-count": "1 !important",
      "transition-duration": "0.001ms !important",
    },
  },
});
// inside a layer: the CLI moves bare keyframes into @theme, where Tailwind drops the ones no utility names
const base = (rules) => ({ "@layer base": rules });

const STATUS = {
  theme: {
    "color-status-queued": "var(--status-queued)",
    "color-status-running": "var(--status-running)",
    "color-status-blocked": "var(--status-blocked)",
    "color-status-done": "var(--status-done)",
  },
  light: {
    "status-queued": "oklch(0.552 0.016 285.938)",
    "status-running": "oklch(0.546 0.245 262.881)",
    "status-blocked": "oklch(0.555 0.163 48.998)",
    "status-done": "oklch(0.527 0.154 150.069)",
  },
  dark: {
    "status-queued": "oklch(0.705 0.015 286.067)",
    "status-running": "oklch(0.707 0.165 254.624)",
    "status-blocked": "oklch(0.828 0.189 84.429)",
    "status-done": "oklch(0.792 0.209 151.711)",
  },
};
const CRITTER = {
  light: {
    "critter-line": "oklch(0.274 0.006 286.033)",
    "critter-face": "oklch(1 0 0)",
    "critter-shade": "oklch(0.92 0.004 286.32)",
    "critter-detail": "oklch(0.552 0.016 285.938)",
    "critter-eye": "oklch(1 0 0)",
    "critter-1": "oklch(0.882 0.059 254.128)",
    "critter-2": "oklch(0.901 0.076 70.697)",
    "critter-3": "oklch(0.905 0.093 164.15)",
    "critter-4": "oklch(0.894 0.057 293.283)",
    "critter-5": "oklch(0.924 0.12 95.746)",
    "critter-6": "oklch(0.892 0.058 10.001)",
  },
  dark: {
    "critter-line": "oklch(0.21 0.006 285.885)",
    "critter-face": "oklch(0.871 0.006 286.286)",
    "critter-shade": "oklch(0.552 0.016 285.938)",
    "critter-detail": "oklch(0.442 0.017 285.786)",
    "critter-eye": "oklch(0.985 0 0)",
    "critter-1": "oklch(0.707 0.165 254.624)",
    "critter-2": "oklch(0.75 0.183 55.934)",
    "critter-3": "oklch(0.765 0.177 163.223)",
    "critter-4": "oklch(0.702 0.183 293.541)",
    "critter-5": "oklch(0.852 0.199 91.936)",
    "critter-6": "oklch(0.712 0.194 13.428)",
  },
};
const withStatus = (more) => ({
  theme: { ...STATUS.theme },
  light: { ...STATUS.light, ...more.light },
  dark: { ...STATUS.dark, ...more.dark },
});

const DRAW = {
  "@keyframes kb-draw": { from: { "stroke-dashoffset": "var(--kb-draw-len, 1)" }, to: { "stroke-dashoffset": "0" } },
  "@keyframes kb-grow": { from: { transform: "scaleY(0)" } },
};
const chart = (name, title, description) => ({
  title,
  description,
  files: { [`ui/${name}.tsx`]: "registry:ui" },
  cssVars: STATUS,
  css: base({ ...DRAW, ...still(`[data-slot="${name}"]`) }),
});
const ui = (...names) => Object.fromEntries(names.map((name) => [`ui/${name}.tsx`, "registry:ui"]));

export const ITEMS = {
  "status-icon": {
    title: "Status Icon",
    description: "Six states of work (idle, queued, running, blocked, failed, done), each its own shape and colour.",
    files: ui("status-icon"),
    cssVars: STATUS,
  },
  critter: {
    title: "Critter",
    description: "A small worker drawn from its name, posed by what it is doing.",
    files: ui("critter"),
    cssVars: withStatus(CRITTER),
    css: base({ ...motion("critter-", ["[data-critter] g"]), ...still("[data-critter]") }),
  },
  "factory-floor": {
    title: "Factory Floor",
    description: "An isometric production line drawn from data: work rides the belts between stations.",
    files: ui("factory-floor"),
    // the parts to build a scene of your own
    also: {
      "iso/parts": ["isoFloor", "isoConveyor", "isoCrate", "isoStack", "isoLabel", "isoZone"],
      "iso/station": ["isoStation"],
    },
    cssVars: STATUS,
    css: base({ ...motion("iso-", [".iso-ring"]), ...still('[data-slot="factory-floor"]') }),
  },
  "run-tape": chart("run-tape", "Run Tape", "Recent runs, one bar each: height is duration, texture is the outcome."),
  "flow-ribbon": chart(
    "flow-ribbon",
    "Flow Ribbon",
    "Where work survives from stage to stage, and where it falls out.",
  ),
  "cycle-strip": chart("cycle-strip", "Cycle Strip", "How long each unit of work took, with p50, p95 and a limit."),
  "task-graph": {
    ...chart("task-graph", "Task Graph", "Tasks and what they wait for."),
    css: base({ ...DRAW, ...motion("iso-flow"), ...still('[data-slot="task-graph"]') }),
  },
  "agent-markdown": {
    title: "Agent Markdown",
    description: "Markdown an agent wrote, safe while it is still arriving.",
    files: ui("agent-markdown"),
  },
  "agent-tool": {
    title: "Agent Tool",
    description: "One tool call: a row that opens to its output and diffs.",
    files: ui("agent-tool"),
  },
  "agent-plan": {
    title: "Agent Plan",
    description: "What the agent means to do, as one row that opens to the list.",
    files: ui("agent-plan"),
  },
  "agent-question": {
    title: "Agent Question",
    description: "A permission, a form or a page to open, answered exactly once.",
    files: ui("agent-question"),
  },
  "agent-chat": {
    title: "Agent Chat",
    description: "A whole session with a coding agent, over the Agent Client Protocol or your own backend.",
    files: ui("agent-chat"),
    also: {
      "chat/acp-chat": ["createAcpChat", "connectAcpChat"],
      "chat/chat-store": ["createChat"],
      "chat/chat-model": ["upsertMessages"],
    },
  },
  look: {
    title: "Kitbash Look",
    description:
      "Optional: restyles your shadcn components and the Kitbash ones together. Drafting paper, ink and orange.",
    type: "registry:item",
    files: { "look/look.css": "registry:lib" },
    npm: ["@fontsource/ibm-plex-mono", "@fontsource/ibm-plex-sans", "@fontsource/ibm-plex-sans-condensed"],
    docs: 'Add this line where you import your global stylesheet, after it: import "@/lib/kitbash/look.css"',
  },
};
