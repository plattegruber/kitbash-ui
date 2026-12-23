import { flushSync, mount } from "svelte";
import Motion from "./Motion.svelte";

export function draw(root: HTMLElement) {
  mount(Motion, { target: root });
  flushSync();
}
