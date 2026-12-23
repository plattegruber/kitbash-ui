// The page scripts/e2e-motion.mjs drives: `?shell=react` (the default) or `?shell=svelte`.
import "@/styles/fonts.css";
import "@/styles/kitbash.css";

const shell = new URLSearchParams(location.search).get("shell") ?? "react";
const root = document.getElementById("root")!;
if (shell === "svelte") (await import("./svelte")).draw(root);
else (await import("./react")).draw(root);
document.documentElement.dataset.ready = shell;
