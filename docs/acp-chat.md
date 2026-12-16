[← README](../README.md)

# Chat over ACP

A chat for one session with a coding agent that speaks the Agent Client Protocol (ACP, protocol version 1): what
the agent streams (text, thinking, tool calls with their diffs and output, a plan, usage) and the questions it stops
to ask. Both docs pages have a Chat section in which a scripted agent plays one session, and the demo app
(`/app.html`) has it as a view. The script, `src/docs/chat-sim.json`, is made of the protocol's own messages.

| Where                                                                  | What                                                                                                                                                                            |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/chat/chat-model.ts`, `chat-store.ts`                         | The state of a chat as plain JSON and the pure updates to it. `createChat()` holds one and tells its subscribers.                                                               |
| `src/core/chat/acp.ts`, `acp-chat.ts`                                  | The protocol edge. `createAcpChat()` is a store whose methods are the handlers an ACP client registers; `connectAcpChat()` sends what the reader does. Neither imports the SDK. |
| the other files of `src/core/chat/`, `ui/schema-form.ts`               | The views and their DOM controllers: transcript, question card, plan, composer, and a JSON Schema's properties as native form fields.                                           |
| `Chat`                                                                 | Both shells: the whole chat in one panel. It fills the height its parent gives it.                                                                                              |
| `ChatThread`, `ChatQuestion`, `ChatPlan`, `ChatComposer`, `SchemaForm` | The pieces, for a layout of your own.                                                                                                                                           |
| `useChat(store)` in React, `chatState(store)` in Svelte                | The store's state for rendering, at most once per animation frame.                                                                                                              |

The examples use this repository's own import paths (`@/core`, `@/react`). In your project they are
`@/kitbash/core/...` and `@/kitbash/react/...` (one file per component), or the `index.ts` barrels if you installed
everything.

## Wiring

The SDK is yours to install (`@agentclientprotocol/sdk`, with `zod` as its peer); nothing in Kitbash imports it. This
is the wiring that `tests/acp-sdk.test.ts` runs with the SDK at both ends. The two snippets below are compiled as
written and run, mounted in both shells, against an agent built with the SDK (`tests/shells-acp-sdk.test.tsx`):

```ts
import { client, PROTOCOL_VERSION, type InitializeResponse, type Stream } from "@agentclientprotocol/sdk";
import { acpClientCapabilities, connectAcpChat, createAcpChat } from "@/core";

/** `stream` is your transport to the agent: a pair of web streams of parsed JSON-RPC messages. */
export async function agentSession(stream: Stream, cwd: string) {
  const chat = createAcpChat();
  const connection = client({ name: "my-app" })
    .onNotification("session/update", chat.sessionUpdate)
    .onRequest("session/request_permission", chat.requestPermission)
    .onRequest("elicitation/create", chat.elicit)
    .onNotification("elicitation/complete", chat.elicitationComplete)
    .connect(stream);
  // when the connection goes, the chat is told: open questions are withdrawn and a running turn fails
  void connection.closed.then(() => chat.close());

  const init = await connection.agent.request<InitializeResponse>("initialize", {
    protocolVersion: PROTOCOL_VERSION,
    clientCapabilities: acpClientCapabilities(),
  });
  chat.start(await connection.agent.request("session/new", { cwd, mcpServers: [] }), init);
  return { chat, link: connectAcpChat(chat, connection.agent) };
}
```

`request<InitializeResponse>` names the response because the SDK's typed overload of `request` is only chosen when
the params are written out as a literal; with `clientCapabilities` coming from a function, the call falls to the
untyped overload and `init` would be `unknown` (`tests/acp-types.test.ts` pins this, and fails when it stops being
true).

The component around it holds no chat of its own:

```tsx
import type { AcpChat, AcpChatLink } from "@/core";
import { Chat, useChat } from "@/react";

/** `chat` and `link` are what `agentSession()` gave: one store for each session. */
export function AgentChat({ chat, link }: { chat: AcpChat; link: AcpChatLink }) {
  const state = useChat(chat);
  return (
    <div className="h-[40rem]">
      <Chat
        key={chat.sessionId()}
        state={state}
        label="Chat with the build agent"
        onSubmit={link.send}
        onStop={link.stop}
        onAnswer={chat.answer}
        onOptionChange={link.setOption}
      />
    </div>
  );
}
```

In Svelte the state is `chatState(chat).current` and the key is a `{#key chat}` block; the Chat section of
`/svelte.html` shows that file.

## How a question reaches the reader, and the agent its answer

The agent asks with a request and waits. `chat.requestPermission` and `chat.elicit` return a promise, and the SDK
sends what it resolves with as the response. The store opens a question, the transcript draws it as a card, and the
card's buttons call `onAnswer(questionId, answer)`, which you hand to `chat.answer`. A question ends exactly once:

| What happens                                            | `session/request_permission` is answered         | `elicitation/create` is answered |
| ------------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| The reader picks an option, a rejecting one included    | `{ outcome: { outcome: "selected", optionId } }` |                                  |
| The reader sends the form                               |                                                  | `{ action: "accept", content }`  |
| The reader opens the page of a URL question             |                                                  | `{ action: "accept" }`           |
| The reader presses Skip or Not now                      |                                                  | `{ action: "decline" }`          |
| Stop, or the turn ends cancelled or with an error       | `{ outcome: { outcome: "cancelled" } }`          | `{ action: "cancel" }`           |
| The agent cancels its request, or the connection closes | `{ outcome: { outcome: "cancelled" } }`          | `{ action: "cancel" }`           |

- **Stop** (`link.stop()`) cancels every open permission and the other questions of the turn, and sends
  `session/cancel`. An elicitation that names no session is not part of a turn: Stop and the end of a turn leave it
  open.
- **A form** is drawn from `requestedSchema` with native controls. Values are read back in the schema's types (a
  number is a number, a multi-select an array) and a field left empty is left out. Sent with a mistake, nothing goes
  to the agent: each mistake is shown under its field and focus moves to the first one.
- **Claude's AskUserQuestion** arrives as a form with `question_0`, `question_0_custom`, and so on. A plain
  string property named `<key>_custom` straight after a choice `<key>` is drawn as that choice's "Other" and sent
  back under its own key, unless either is required. `createAcpChat({ conventions: { otherField: false } })` turns
  that off.
- **A URL question** shows the address and its host. "Open" opens it (`onOpen`, else `window.open`) and only then
  answers `accept`; the card then waits, without counting as a question on the reader, until the agent sends
  `elicitation/complete`. That notification says the page is finished, not that it worked.
- **A press that is an accident is dropped**: the second click of a double click, a held key, and anything within
  400 ms of a question appearing or ending, so an answer meant for one question is not given to the next.
- While a question waits, the header reads "Needs you", a row above the composer names the oldest one and takes the
  reader to it, and that question holds the view's one primary button (a permission whose first option rejects or
  is remembered has none). With none waiting, Send is primary while the chat is idle; while the agent works the
  button is Stop, which is not a primary action.

## What your app must do

- Give each session its own `<Chat>`: a `key` in React, a `{#key}` block in Svelte. What a chat holds itself (the
  draft, a half-filled form, where the reader is) is then not carried into the next session.
- Give `label` a value that is unique among the chats on the page. It names the transcript for assistive
  technology and is the title until the session has one.
- `draft` with `onDraftChange` is the composer's text, held by your app: the box shows it, so a transcript can be
  written into it (the caret stays where the reader had it), and every change comes back. `draft` alone is only the
  text the box starts with. In Svelte, `bind:draft` does the same.
- Pass `onOptionChange` if the reader may change mode or model: without it the header has no menus.
- A store of your own in place of `createChat()` needs `get()` and `subscribe()`, and `get()` must return the same
  object until something changes.
- `SchemaForm` used on its own goes inside your `<form novalidate>`: read it with `readSchemaForm(form, fields)`
  and pass the `errors` back in. A question's own form already has `novalidate`. The `name` of a control is never
  the agent's key alone (it is prefixed, so a key such as `parentNode` or `remove` cannot stand in for a member of
  the form): find a control by `data-field`, the field's number, not by name.
- `ChatThread` used on its own announces nothing to a screen reader; the live regions are in `Chat`.
- An agent's Markdown may name an image at any `http(s)` address, and the chat draws it: the browser then requests
  that address. If the agent reads text you do not trust, limit `img-src` with a content security policy.
- In a webview, pass `onOpen` and `onCopy` (see [Running in Tauri](tauri.md)).

## What is not covered

- @-mentions. (The commands an agent advertises are listed when the reader types "/": `Chat` offers
  `chatCommands(state)` unless you pass `commands` of your own, and `commands={[]}` turns the list off.) An
  attachments UI (`link.send(text, attachments)` takes them; there is no picker), and audio.
- Terminal output as it streams and a subagent's own session: a tool call that has either shows a labelled
  placeholder.
- Paging through `session/load`. A replay into an empty store is handled; paging is not.
- Plans whose entries have ids (the plan is replaced whole each time), compaction, and queueing a second prompt
  while a turn runs (the text stays in the composer until the turn ends).
- The v2 draft of the protocol, and syntax highlighting in code and diffs.
- What the agent may send only to a client that asks for it: `plan_update` and `plan_removed`, compaction,
  subagent sessions and inter-session messages (`acpClientCapabilities()` advertises none of them, and an agent that
  sends one anyway is ignored, the state unchanged), and `fs/*` and `terminal/*` requests (not advertised, and the
  wiring above registers no handler, so the SDK answers that the method is not found).
- Known and left as they are: pressing Stop on several separate occasions sends `session/cancel` each time; the
  composer replaces an `aria-describedby` you pass with its own hint; a single choice with "Other" cannot send
  both an option and a note; while the reader types, the browser's own `maxlength` counts UTF-16 units, so an emoji
  counts as two there (the check made on sending counts code points); a page the browser refused to open cannot be
  told from one it opened. Under touch the buttons that answer, Show, Latest, Send and Stop are
  44 px tall; the header menus, the rows that open a tool or the plan, and copy buttons are smaller.
- Never run: a real agent process (in CI or by hand; the agent at the other end of every test is scripted, with
  the SDK or without), Tauri, Safari, Firefox, Windows, and a screen reader.

## A chat without ACP

An app that is handed whole messages (it polls its backend for the tail of a session, say) needs no protocol edge.
`upsertMessage(state, { messageId, from, text })` adds a message, or replaces the one with that `messageId` where it
stands (text that grew, or was edited); `from` is `user`, `agent` or `thought`, and `parts` may stand in for `text`.
`upsertMessages(state, list)` does that for each message of a list, keeps what is missing from it (a list that is only
the last page slides), and gives back the same state when nothing changed. One message at a time or the whole list
at once, the state is the same.

```ts
import { createChat, upsertMessages, type ChatMessageInput } from "@/core";

const chat = createChat();
let turn: number | undefined;

/** Each poll: the session's messages (or the last page of them) as { messageId, from, text }, and whether it still works. */
export function onPoll(messages: ChatMessageInput[], working: boolean) {
  chat.update((state) => upsertMessages(state, messages));
  if (turn !== undefined && !working) {
    chat.endTurn(turn, { kind: "stop", reason: "end_turn" });
    turn = undefined;
  }
}

/** The reader sent: show it now, and wait for the reply. */
export function send(text: string) {
  turn = chat.startTurn([{ type: "text", text }]);
  void postToBackend(text);
}
```

- `startTurn` shows the reader's words at once, and the chat reads "Working" until `endTurn`, which is also what
  says "Agent finished." and the first sentence of the reply aloud: a message that arrives outside a turn is shown
  but not announced. When the poll brings the reader's message back with the same parts, it confirms the copy already
  shown (which takes the `messageId`) instead of adding it again.
- While a turn runs, the agent's message written last is drawn as text still arriving, as streamed text is.
- `Chat` needs only `state`, `label` and `onSubmit`. Without `onStop` there is no Stop: while a turn runs the button
  reads Send, is `aria-disabled` and secondary, and the draft stays in the box until the turn ends. `onAnswer` is
  only needed where something asks (`chat.ask`).

The composer takes the app's own things: `composerStart` and `composerEnd` on `Chat` (`start` and `end` on
`ChatComposer`) go inside its frame, before and after the text, and `composerHint` (`hint`) replaces the line under
the box while the app owns the state. That line is the box's description and not a live region, so a clock in it
does not chatter; a state that must be heard needs its own signal (a toggle's `aria-pressed`). Where the addons
leave the text too little room, the text takes a line of its own. `Icon` has `mic`; the microphone is the app's,
and Kitbash records nothing. The Plain chat section of both docs pages has a context chip and a Dictate button that
toggles a simulated recording, with a `StatusLamp` while it records.

```tsx
<Chat
  state={useChat(chat)}
  label="Chat about a work order"
  onSubmit={send}
  composerStart={<ContextChip />}
  composerEnd={<DictateButton />}
  composerHint={recording ? `Recording · ${time}. Press Dictate again to finish.` : undefined}
/>
```

In Svelte `composerStart` and `composerEnd` are snippets. To put a transcript into the box, hold the draft: `draft`
with `onDraftChange` (Svelte: `bind:draft`), and write the transcript into it when dictation stops; a reader who
is typing keeps the caret where it was. Not covered: messages are never removed. A change to how the reader's own words begin reads as another transcript
(`chatContinues`): the thread is drawn anew, and what was opened or half-filled in it is let go.
