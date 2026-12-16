[← README](../README.md)

# Running in Tauri

**None of this section has been run.** This repository has no Tauri project and no test for one. What it says about
the SDK and the Claude adapter was read in their packages; what it says about Tauri itself is from memory of its
documentation and was not verified.

What was checked in the packages: the SDK's stable entry imports no `node:` module and needs `MessageChannel`, so
it runs in a webview; `zod` is a required peer; a `Stream` is a pair of web streams of parsed messages; the default
limit for one message is 32 MB. The Claude adapter needs Node 22 or later when run from npm, or ships as standalone
executables of two files that must sit together, and needs a Claude login.

There are two places to put the connection:

1. **In the webview** (quickest to start). Spawn the agent with the shell plugin, build the `Stream` yourself (each
   line of stdout is `JSON.parse`d and enqueued; each outgoing message is written as `JSON.stringify(message)` and a
   newline) and pass it to `agentSession(stream, cwd)` from [Chat over ACP](acp-chat.md#wiring).
2. **In Rust** (recommended). The connection is owned by the backend and messages are forwarded over a channel; the
   webview has no SDK. Feed the store with what arrives (`chat.sessionUpdate(params)`,
   `chat.requestPermission({ params, requestId })`, `chat.elicit({ params, requestId })`) and send what the
   promises resolve with back through `invoke`. This survives a reload of the webview and keeps the permission to
   spawn out of the page.

Whichever you choose:

- **Capabilities.** Grant spawn with a scope that names only the agent, writing to its stdin, and kill; and the
  opener for URLs.
- **Process lifetime.** Kill the agent when the window closes. A child owned by the webview is orphaned by a reload,
  and its open questions are lost.
- **Finding the agent.** A GUI app does not inherit the shell's `PATH`, so `npx` is unreliable. Prefer the
  standalone executable: ship both of its files, or set `CLAUDE_CODE_EXECUTABLE`.
- **Content security policy.** With `img-src 'self' data:` the images an agent sends as content still show (they
  are `data:` URLs); an image its Markdown names at an `http(s)` address is then not requested and shows as broken.
- **Links and the clipboard.** Pass `onOpen` (links and a question's page go to your opener instead of
  `window.open`) and `onCopy` (your clipboard instead of the page's). If `onOpen` throws or rejects, the page
  counts as not opened and the agent is not told `accept`.
- **A reload.** `ChatState` is plain JSON. To come back after a reload, either keep it and start the store with
  `createAcpChat({ initial: saved })` and `session/resume` (questions that were open come back cancelled: nobody is
  waiting for their answer any more), or start empty and `session/load`; not both, or the history is there twice.
