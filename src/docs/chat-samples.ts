/**
 * Framework-free sample data for the Chat section, shared by both docs pages. The live chat there is played by
 * `chat-sim.ts`; what is here are the small specimens beside it and the wiring sample. The questions are not written
 * by hand: each is a real ACP request put through a `createAcpChat()` store, so a specimen is exactly what a
 * transcript would hold.
 */
import {
  createAcpChat,
  schemaFields,
  type AcpElicitationRequest,
  type AcpPermissionRequest,
  type ChatPlanEntry,
  type ChatQuestion,
  type SchemaField,
} from "@/core";
import { CHAT_SIM_SCRIPT, type ChatSimFrame } from "./chat-sim";

/** Copy of the section that both pages show as plain text. Paragraphs that set code apart are written in each page. */
export const CHAT_TEXT = {
  lede: "A conversation with a coding agent over the Agent Client Protocol: what the agent streams, and the questions it asks and waits on. The session here is scripted; the store, the protocol edge and the components are the ones a real connection drives.",
  label: "Chat with the build agent",
  replay: "Replay",
  wireEmpty: "Nothing yet. Scroll the chat into view and the session starts.",
  open: "Open · one of each kind of ask",
  settled: "Settled · one line each",
  plan: "Plan · one row that opens to the list",
  composer: "Composer · while a question is open, Send steps back",
  composerLabel: "Message the build agent",
  form: "A JSON Schema's properties as native fields",
  read: "Read values",
  said: "Answer one: the call is shown here.",
  readHint: "readSchemaForm(form, fields)",
};

/** How a message the agent received is tagged in the wire log. */
export const WIRE_KIND: Record<ChatSimFrame["kind"], string> = {
  request: "Request",
  notification: "Notification",
  response: "Response",
};
/** The body of a received message on one line, cut where it stops being worth reading. */
export function wireBody(frame: ChatSimFrame): string {
  const text = JSON.stringify(frame.body) ?? "";
  return text.length > 220 ? `${text.slice(0, 220)}…` : text;
}

/* ── questions ── */

const step = (name: string) => CHAT_SIM_SCRIPT.turn.find((candidate) => candidate.as === name)?.params;

/** A form as an MCP server would ask it: two fields, one of them required. */
const BRANCH_FORM: AcpElicitationRequest = {
  mode: "form",
  message: "Where should the pull request go?",
  requestedSchema: {
    type: "object",
    properties: {
      branch: { type: "string", title: "Target branch", description: "The branch the change is merged into." },
      draft: { type: "boolean", title: "Open as a draft", default: true },
    },
    required: ["branch"],
  },
};
/** A mode this chat does not know: it can only be dismissed. */
const VOICE: AcpElicitationRequest = { mode: "voice", message: "Say the passphrase to continue." };

export interface QuestionSpecimens {
  /** One open question of each kind of ask. */
  permission: ChatQuestion;
  form: ChatQuestion;
  page: ChatQuestion;
  /** The page was opened and has not reported back. */
  awaiting: ChatQuestion;
  unsupported: ChatQuestion;
  /** Ended questions, one of each outcome a reader meets. */
  settled: ChatQuestion[];
}

function questionSpecimens(): QuestionSpecimens {
  const chat = createAcpChat();
  const permission = step("edit") as AcpPermissionRequest;
  const page = step("page") as AcpElicitationRequest;
  let requests = 0;
  const last = (): ChatQuestion =>
    chat
      .get()
      .items.filter((item): item is ChatQuestion => item.kind === "question")
      .at(-1)!;
  const allow = (): string => (void chat.requestPermission({ params: permission, requestId: ++requests }), last().id);
  const elicit = (params: AcpElicitationRequest): string => (
    void chat.elicit({ params, requestId: ++requests }),
    last().id
  );
  const elicitationId = (n: number) => ({ ...page, elicitationId: `elic_specimen_${n}` });

  const open = { permission: allow(), form: elicit(BRANCH_FORM), page: elicit(page), unsupported: elicit(VOICE) };
  const awaiting = elicit(elicitationId(1));
  chat.answer(awaiting, { type: "accept" });

  const settled = [allow(), allow(), elicit(BRANCH_FORM), elicit(BRANCH_FORM), elicit(elicitationId(2)), elicit(VOICE)];
  chat.answer(settled[0], { type: "option", optionId: "allow-with-updates" });
  chat.answer(settled[1], { type: "option", optionId: "reject" });
  chat.answer(settled[2], { type: "form", values: { branch: "release/2.4", draft: true } });
  chat.answer(settled[3], { type: "decline" });
  chat.answer(settled[4], { type: "accept" });
  chat.elicitationComplete({ elicitationId: "elic_specimen_2" });
  chat.answer(settled[5], { type: "cancel" });
  // the agent took one back before it was answered
  const withdrawn = allow();
  chat.withdrawRequest(requests);

  const questions = new Map(
    chat
      .get()
      .items.filter((item): item is ChatQuestion => item.kind === "question")
      .map((question) => [question.id, question]),
  );
  const get = (id: string): ChatQuestion => questions.get(id)!;
  return {
    permission: get(open.permission),
    form: get(open.form),
    page: get(open.page),
    awaiting: get(awaiting),
    unsupported: get(open.unsupported),
    settled: [...settled, withdrawn].map(get),
  };
}

export const QUESTION_SPECIMENS = questionSpecimens();

/* ── plan ── */

export const PLAN_SPECIMEN: ChatPlanEntry[] = [
  { title: "Read the webhook sender", status: "done" },
  { title: "Decide how to back off", status: "done" },
  { title: "Changing the retry loop", status: "running", priority: "high" },
  { title: "Run the webhook tests", status: "queued" },
  { title: "Open the pull request", status: "queued", priority: "low" },
];

/* ── schema form ── */

/** One field of each kind the form language has: text, a long list of choices, a number, several choices, a switch. */
export const FORM_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", title: "Release title", description: "Shown in the changelog.", maxLength: 60 },
    channel: {
      type: "string",
      title: "Channel",
      enum: ["canary", "beta", "stable", "lts", "internal", "staging", "preview"],
      default: "beta",
    },
    percent: {
      type: "integer",
      title: "Rollout",
      description: "Percent of receivers that get it first.",
      minimum: 1,
      maximum: 100,
      default: 10,
    },
    notify: {
      type: "array",
      title: "Notify",
      items: {
        anyOf: [
          { const: "oncall", title: "On call" },
          { const: "owners", title: "Code owners" },
        ],
      },
      default: ["oncall"],
    },
    dryRun: { type: "boolean", title: "Dry run", default: true },
  },
  required: ["title"],
};
export const FORM_FIELDS: SchemaField[] = schemaFields(FORM_SCHEMA);

/* ── wiring ── */

/** The SDK wiring: the example of docs/acp-chat.md, word for word (a test compares them), and the one tests/acp-sdk.test.ts runs. */
export const CHAT_WIRING = `import { client, PROTOCOL_VERSION, type InitializeResponse, type Stream } from "@agentclientprotocol/sdk";
import { acpClientCapabilities, connectAcpChat, createAcpChat } from "@/core";

/** \`stream\` is your transport to the agent: a pair of web streams of parsed JSON-RPC messages. */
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
}`;

/** The component around it, in React. */
export const CHAT_WIRING_REACT = `import type { AcpChat, AcpChatLink } from "@/core";
import { Chat, useChat } from "@/react";

/** \`chat\` and \`link\` are what \`agentSession()\` gave: one store for each session. */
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
}`;

/** The same in Svelte. */
export const CHAT_WIRING_SVELTE = `<script lang="ts">
  import type { AcpChat, AcpChatLink } from "@/core";
  import { Chat, chatState } from "@/svelte";

  // \`chat\` and \`link\` are what \`agentSession()\` gave: one store for each session
  let { chat, link }: { chat: AcpChat; link: AcpChatLink } = $props();
  const live = $derived(chatState(chat));
</script>

<div class="h-[40rem]">
  {#key chat}
    <Chat
      state={live.current}
      label="Chat with the build agent"
      onSubmit={link.send}
      onStop={link.stop}
      onAnswer={chat.answer}
      onOptionChange={link.setOption}
    />
  {/key}
</div>`;
