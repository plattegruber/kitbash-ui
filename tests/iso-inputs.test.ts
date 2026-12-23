// What every iso part does with what it is given (tests/fixtures/iso-inputs.ts): an edge value it can draw is drawn,
// without a NaN or an Infinity in the markup and inside the viewBox; a value it cannot draw throws, at once, an error
// that names the part and the prop (AGENTS.md: "a part that cannot draw at all throws an error that names the part
// and the prop. Never emit NaN"). The cases run in a worker this test stops after a while: a part that loops for ever
// on an input (isoFloor and a scanner given an Infinity size once did) fails the test instead of hanging it.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { build, type Rolldown } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as arm from "../src/core/iso/arm";
import * as buildings from "../src/core/iso/buildings";
import * as crane from "../src/core/iso/crane";
import * as critter from "../src/core/iso/iso-critter";
import * as floor from "../src/core/iso/factory-floor";
import * as lane from "../src/core/iso/lane";
import * as mast from "../src/core/iso/mast";
import * as motion from "../src/core/iso/motion";
import * as parts from "../src/core/iso/parts";
import * as projection from "../src/core/iso/projection";
import * as rack from "../src/core/iso/rack";
import * as route from "../src/core/iso/route";
import * as rover from "../src/core/iso/rover";
import * as scene from "../src/core/iso/scene";
import * as station from "../src/core/iso/station";
import type { InputResult } from "./fixtures/iso-inputs";

/** How long one case may take, in ms: every one takes a few. */
const CASE_MS = 2000;

const dir = mkdtempSync(join(tmpdir(), "iso-inputs-"));
let results: InputResult[] = [];
let stuck: string | undefined;

beforeAll(async () => {
  const out = (await build({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      minify: false,
      lib: { entry: new URL("./fixtures/iso-inputs.ts", import.meta.url).pathname, formats: ["es"], fileName: "cases" },
    },
  })) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
  const chunk = [out].flat()[0].output.find((o) => o.type === "chunk")!;
  const file = join(dir, "cases.mjs");
  writeFileSync(file, chunk.code);
  // the worker runs the cases one by one, saying which it starts; a case that does not end in time stops it
  const worker = new Worker(
    `const { parentPort } = require("node:worker_threads");
     import(${JSON.stringify(pathToFileURL(file).href)}).then(({ cases, run }) => {
       parentPort.postMessage({ count: cases.length });
       cases.forEach((c, i) => {
         parentPort.postMessage({ start: i, name: c.part + " " + c.name });
         parentPort.postMessage({ done: i, result: run(c) });
       });
       parentPort.postMessage({ end: true });
     });`,
    { eval: true },
  );
  await new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (name: string) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        stuck = name;
        void worker.terminate().then(() => resolve());
      }, CASE_MS);
    };
    arm("loading the cases");
    worker.on("message", (m) => {
      if ("start" in m) arm(m.name);
      else if ("done" in m) results.push(m.result);
      else if ("end" in m) {
        clearTimeout(timer);
        void worker.terminate().then(() => resolve());
      }
    });
    worker.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}, 120_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The exported iso functions the cases leave out, and why: the projection maths every part draws through (numbers in,
 * numbers out, on the hottest path there is), and a DOM controller (tests/iso-motion.test.ts runs it in a document).
 */
const LEFT_OUT = ["project", "planeMatrix", "silhouette", "attachMotion"];

describe("iso parts and what they are given", () => {
  it("covers every function the iso kit exports", () => {
    const exported = [
      arm,
      buildings,
      crane,
      critter,
      floor,
      lane,
      mast,
      motion,
      parts,
      projection,
      rack,
      route,
      rover,
      scene,
      station,
    ]
      .flatMap((m) => Object.entries(m))
      .filter(([, v]) => typeof v === "function")
      .map(([name]) => name);
    const covered = new Set(results.map((r) => r.part));
    expect(exported.filter((name) => !covered.has(name) && !LEFT_OUT.includes(name))).toEqual([]);
  });

  it("every case ends in time: no input makes a part loop for ever", () => {
    expect(stuck).toBeUndefined();
    expect(results.length).toBeGreaterThan(300);
  });

  it("draws every edge value it can: no error, no NaN or Infinity in the markup, every part inside the viewBox", () => {
    const drawn = results.filter((r) => !r.prop);
    expect(drawn.length).toBeGreaterThan(70);
    const wrong = drawn
      .filter((r) => r.error || r.bad || r.outside)
      .map((r) => `${r.part} ${r.name}: ${r.error ?? (r.bad ? `markup ${r.bad}` : r.outside)}`);
    expect(wrong).toEqual([]);
  });

  it("throws on every value it cannot draw at once, naming the part and the prop", () => {
    const refused = results.filter((r) => r.prop);
    expect(refused.length).toBeGreaterThan(200);
    const wrong = refused
      .filter((r) => !r.error || !new RegExp(`^Error: ${escape(r.part)}: .*\`${escape(r.prop!)}\``).test(r.error))
      .map((r) => `${r.part} ${r.name}: ${r.error ?? `no error${r.bad ? `, markup ${r.bad}` : ""}`}`);
    expect(wrong).toEqual([]);
    // before it draws anything: a tenth of a second is far more than any check takes
    expect(refused.filter((r) => r.ms > 100).map((r) => `${r.part} ${r.name}: ${r.ms.toFixed(0)} ms`)).toEqual([]);
  });
});
