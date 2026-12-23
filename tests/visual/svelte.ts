import { mount } from "svelte";
import type { Shot } from "./catalogue";
import Catalogue from "./Catalogue.svelte";

export function draw(root: HTMLElement, shots: Shot[]) {
  mount(Catalogue, { target: root, props: { shots } });
}
