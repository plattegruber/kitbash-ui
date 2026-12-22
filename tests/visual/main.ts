// The page `npm run visual` photographs: every shot of the catalogue drawn by one shell (`?shell=react`, the default,
// or `?shell=svelte`, which draws only the shots marked `both`).
import "@/styles/fonts.css";
import "@/styles/kitbash.css";
import { SHOTS } from "./catalogue";

const shell = new URLSearchParams(location.search).get("shell") ?? "react";
const shots = shell === "svelte" ? SHOTS.filter((s) => s.both) : SHOTS;
const root = document.getElementById("root")!;

// both draw before they return
if (shell === "svelte") (await import("./svelte")).draw(root, shots);
else (await import("./react")).draw(root, shots);

// ready once every face of the type is loaded, not only those used so far
await Promise.all([...document.fonts].map((face) => face.load()));
await document.fonts.ready;
document.documentElement.dataset.ready = shell;
