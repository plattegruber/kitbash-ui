import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openQuestions } from "../src/core";
import { createForeman, type ForemanEffects } from "../src/example/foreman";
import { initialState, waitingOnYou, type FactoryState } from "../src/example/sim";

const setup = () => {
  const sim: FactoryState = initialState();
  const effects: ForemanEffects = { approve: vi.fn(), back: vi.fn(), file: vi.fn(), run: vi.fn() };
  const foreman = createForeman(() => sim, effects);
  return { sim, effects, foreman, n: waitingOnYou(sim)[0]!.n };
};

describe("example foreman", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks to merge the oldest pull request waiting on the reader, and merges it when told to", async () => {
    const { foreman, effects, n } = setup();
    foreman.ping();
    await vi.runAllTimersAsync();
    const [q] = openQuestions(foreman.store.get());
    expect(q?.title).toBe(`Merge #${n}?`);
    foreman.store.answer(q!.id, { type: "option", optionId: "merge" });
    await vi.runAllTimersAsync();
    expect(effects.approve).toHaveBeenCalledWith(n);
    expect(openQuestions(foreman.store.get())).toEqual([]);
  });

  it("withdraws the question when the reader settles the order elsewhere", async () => {
    const { foreman, effects, n } = setup();
    foreman.ping();
    await vi.runAllTimersAsync();
    expect(openQuestions(foreman.store.get())).toHaveLength(1);
    foreman.settled(n);
    await vi.runAllTimersAsync();
    expect(openQuestions(foreman.store.get())).toEqual([]);
    expect(effects.approve).not.toHaveBeenCalled();
  });

  it("withdraws the question at once when the order was settled before it opened", async () => {
    const { foreman, effects, n } = setup();
    foreman.ping();
    foreman.settled(n); // still running the tests: no question yet
    await vi.runAllTimersAsync();
    expect(openQuestions(foreman.store.get())).toEqual([]);
    expect(effects.approve).not.toHaveBeenCalled();
  });

  it("merges from a command, and refuses a pull request that is not waiting", async () => {
    const { foreman, effects, n } = setup();
    void foreman.runner.send(`/merge ${n}`);
    await vi.runAllTimersAsync();
    expect(effects.approve).toHaveBeenCalledWith(n);
    void foreman.runner.send("/merge 1");
    await vi.runAllTimersAsync();
    expect(effects.approve).toHaveBeenCalledTimes(1);
  });
});
