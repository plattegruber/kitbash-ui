/**
 * `createAcpChat()`: a chat store for an Agent Client Protocol session. It is `createChat()` (`chat-store`) plus the
 * handlers an ACP client registers, each of which accepts the SDK's handler context or the bare params, and every one
 * of which is a closure, so the wiring is
 *
 *     client()
 *       .onNotification("session/update", chat.sessionUpdate)
 *       .onRequest("session/request_permission", chat.requestPermission)
 *       .onRequest("elicitation/create", chat.elicit)
 *       .onNotification("elicitation/complete", chat.elicitationComplete)
 *
 * `connectAcpChat(chat, connection.agent)` gives the three things a composer and a header need: `send`, `stop` and
 * `setOption`. Nothing here imports the SDK; the mapping itself is in `acp`.
 *
 * A question the agent asks stays open until exactly one of these happens, and the request is answered accordingly:
 * the reader answers (the answer), the reader presses Stop or the turn fails (cancelled / `cancel`), the agent cancels
 * the request or the connection closes (the handler's `signal`, or `withdrawRequest`: cancelled / `cancel`).
 */
import { createChat, type ChatAbortSignal, type ChatAsked, type ChatStore } from "./chat-store";
import {
  addNotice,
  appendChunk,
  type ChatOption,
  type ChatPart,
  type ChatQuestionInput,
  type ChatState,
} from "./chat-model";
import {
  acpAnswer,
  acpChunk,
  acpElicitation,
  acpEnd,
  acpOptions,
  acpPermission,
  acpPrompt,
  acpSession,
  acpSetOption,
  acpUpdate,
  type AcpChunk,
  type AcpElicitationComplete,
  type AcpElicitationRequest,
  type AcpElicitationResponse,
  type AcpInitialize,
  type AcpOptionRequest,
  type AcpPermissionRequest,
  type AcpPermissionResponse,
  type AcpPromptBlock,
  type AcpPromptCapabilities,
  type AcpPromptResponse,
  type AcpSessionNotification,
  type AcpSessionStart,
} from "./acp";

/** The part of the SDK's handler context the chat reads. Anything else on it is ignored. */
export interface AcpContext<Params> {
  params: Params;
  /** The JSON-RPC id of the request being handled, for `withdrawRequest`. */
  requestId?: string | number | null;
  /** Aborted when the agent cancels the request or the connection closes: the question is withdrawn. */
  signal?: ChatAbortSignal | null;
}

/** What `start` takes: the response of `session/new`, or of `session/load` / `session/resume` with the id you asked for. */
export interface AcpSession extends AcpSessionStart {
  sessionId: string;
}

/** Conventions of particular agents that the chat follows. */
export interface AcpConventions {
  /** Fold a `<key>_custom` text field into its choice field as "Other" (the Claude adapter's questions). Default true. */
  otherField?: boolean;
}

export interface AcpChatOptions {
  /** A persisted state to start from (see `createChat`). */
  initial?: ChatState;
  conventions?: AcpConventions;
  /** Builds what a refused request rejects with. Default: an `Error` with `code`, which the SDK sends as -32603; pass `(code, message) => new RequestError(code, message)` from the SDK to send the code itself. */
  requestError?: (code: number, message: string) => unknown;
}

/** What `prompt` calls to send the blocks: it resolves with the result of `session/prompt`. */
export type AcpSend = (blocks: AcpPromptBlock[]) => PromiseLike<AcpPromptResponse | null | undefined | void>;

export interface AcpChat extends ChatStore {
  /** The session `start` was given; undefined before that and after `reset`. */
  sessionId: () => string | undefined;
  /** Takes the session's id, options and the agent's name. From then on, traffic for another session is not accepted. */
  start: (session: AcpSession, init?: AcpInitialize | null) => void;
  /** The handler of `session/update`. An update for another session is ignored. */
  sessionUpdate: (ctx: AcpContext<AcpSessionNotification> | AcpSessionNotification) => void;
  /** The handler of `session/request_permission`: opens the question and resolves with the response to send. */
  requestPermission: (ctx: AcpContext<AcpPermissionRequest> | AcpPermissionRequest) => Promise<AcpPermissionResponse>;
  /** The handler of `elicitation/create`: opens the question and resolves with the response to send. */
  elicit: (ctx: AcpContext<AcpElicitationRequest> | AcpElicitationRequest) => Promise<AcpElicitationResponse>;
  /** The handler of `elicitation/complete`: the page of a URL question is finished. An unknown id does nothing. */
  elicitationComplete: (ctx: AcpContext<AcpElicitationComplete> | AcpElicitationComplete) => void;
  /** Withdraws the question of an in-flight request, by its JSON-RPC id (strictly equal: 1 is not "1"). For apps that handle `$/cancel_request` themselves. */
  withdrawRequest: (requestId: string | number) => boolean;
  /** One turn: shows what the reader sent, calls `send` with the blocks, and ends the turn with what it gave or threw. It never rejects. */
  prompt: (text: string, send: AcpSend, attachments?: ChatPart[]) => Promise<void>;
  /** Sets an option at once and returns the request that tells the agent, or null when there is nothing to send. */
  setOption: (id: string, value: string | boolean) => AcpOptionRequest | null;
}

/** The two calls `connectAcpChat` makes. The SDK's client context (`connection.agent`) is one. */
export interface AcpPort {
  request(method: string, params?: unknown): Promise<unknown>;
  notify(method: string, params?: unknown): Promise<void>;
}

/** What `connectAcpChat` returns: the callbacks of a chat's composer and header. None of them rejects. */
export interface AcpChatLink {
  /** Sends a prompt with `session/prompt` and runs the turn (see `AcpChat.prompt`). */
  send: (text: string, attachments?: ChatPart[]) => Promise<void>;
  /** The reader pressed Stop: cancels the open questions and sends `session/cancel`. */
  stop: () => void;
  /** Changes an option on the agent. A refusal puts the old value back and says so in a notice. */
  setOption: (id: string, value: string | boolean) => Promise<void>;
}

const PERMISSION = "session/request_permission";
const ELICITATION = "elicitation/create";
const INVALID_PARAMS = -32602;
const OTHER_SESSION = "Invalid params: this client is not showing that session";
const NO_SESSION = "No session has been started";
const NOT_SENT = "Some attachments were not sent: this agent does not accept them";
const NOT_CHANGED = "could not be changed";

// A session can restart with the same id. Count starts and resets without adding to the public chat API.
const optionEpoch = new WeakMap<AcpChat, number>();

/** The updates that are the agent's own output: after one, a user message that arrives is not an echo of the prompt. */
const AGENT_OUTPUT: Record<string, true> = {
  agent_message_chunk: true,
  agent_thought_chunk: true,
  tool_call: true,
  tool_call_update: true,
};

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const words = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/** A handler's argument, taken apart: the SDK's context has the payload under `params`, a bare payload has `marker`. */
function unwrap<Params>(arg: unknown, ...markers: string[]): AcpContext<Params> {
  if (!isRecord(arg) || !isRecord(arg.params) || markers.some((marker) => Object.hasOwn(arg, marker)))
    return { params: arg as Params };
  const { requestId, signal } = arg;
  const live = isRecord(signal) || typeof signal === "function" ? (signal as unknown as ChatAbortSignal) : undefined;
  return {
    params: arg.params as Params,
    ...((typeof requestId === "string" || typeof requestId === "number") && { requestId }),
    ...(live && typeof live.addEventListener === "function" && { signal: live }),
  };
}

/** What a part must hold to be shown and sent, by its kind. A part of no known kind is not one. */
const SOUND_PART: Record<string, (part: Json) => boolean> = {
  text: (part) => typeof part.text === "string" && part.text !== "",
  image: (part) => typeof part.src === "string",
  link: (part) => words(part.href) !== undefined && typeof part.label === "string",
  file: (part) => words(part.name) !== undefined,
  other: (part) => typeof part.label === "string",
};

const soundPart = (part: unknown): part is ChatPart =>
  isRecord(part) &&
  typeof part.type === "string" &&
  Object.hasOwn(SOUND_PART, part.type) &&
  SOUND_PART[part.type](part);
const blankText = (part: unknown): boolean => isRecord(part) && part.type === "text" && part.text === "";

/** The reader's own message of a turn, while the agent may still send it back. */
interface Echo {
  /** What the reader's message holds. */
  parts: ChatPart[];
  /** How far the agent's copy has got: the part, and the characters of it when it is text. */
  index: number;
  offset: number;
  /** The chunks taken for the echo so far. They are shown after all if the rest turns out to be something else. */
  held: AcpChunk[];
}

/** True when `chunk` continues the agent's copy of the reader's message; it then counts as received. */
function continues(echo: Echo, chunk: AcpChunk): boolean {
  const first = echo.held[0]?.messageId;
  if (first !== undefined && chunk.messageId !== undefined && chunk.messageId !== first) return false;
  const expected = echo.parts[echo.index];
  if (expected === undefined) return false;
  if (chunk.part.type === "text") {
    if (expected.type !== "text" || !expected.text.startsWith(chunk.part.text, echo.offset)) return false;
    echo.offset += chunk.part.text.length;
    if (echo.offset < expected.text.length) return true;
  } else if (expected.type === "text" || echo.offset > 0) return false;
  echo.index++;
  echo.offset = 0;
  return true;
}

/**
 * A chat store that speaks ACP: `createChat()` plus `start`, the four inbound handlers, `prompt` and `setOption`.
 *
 * - Session: once `start` named a session, an update for another one is ignored and a request for another one rejects
 *   (see `requestError`); traffic that names no session is accepted. `reset` forgets the session.
 * - Questions: `requestPermission` and `elicit` resolve with the protocol response however the question ends. A
 *   withdrawn permission answers `cancelled`, a withdrawn elicitation `cancel`; neither ever rejects for that.
 * - Echo: an agent may send the reader's prompt back as `user_message_chunk`s. They are matched against the message
 *   the turn already shows, as a growing prefix, until the agent's first output or question of that turn; a chunk
 *   that does not fit starts a new user message (with whatever was held back).
 * - Options: an option made from the session's older `modes` is set with `session/set_mode`, any other with
 *   `session/set_config_option`.
 */
export function createAcpChat(options: AcpChatOptions = {}): AcpChat {
  const store = createChat({ initial: options.initial });
  const otherField = options.conventions?.otherField !== false;
  const refuse =
    options.requestError ?? ((code: number, message: string): unknown => Object.assign(new Error(message), { code }));

  let session: string | undefined;
  let capabilities: AcpPromptCapabilities | null = null;
  /** The session came with the older `modes`, and these are the ids of its real config options. */
  let modes = false;
  let configIds = new Set<string>();
  /** Question id → the JSON-RPC id of the request that is waiting for it. In-flight requests only. */
  const requests = new Map<string, string | number>();
  /** `elicitationId` → the question of that page. */
  const pages = new Map<string, string>();
  /** Turn → the echo that may still come for its prompt. */
  const echoes = new Map<number, Echo>();

  const foreign = (sessionId: unknown): boolean =>
    session !== undefined && typeof sessionId === "string" && sessionId !== session;
  /** The agent said or asked something in the turn it is working on: its copy of that prompt is not coming any more. */
  const endEcho = (): void => {
    const turn = store.get().turns[0];
    if (turn !== undefined) echoes.delete(turn);
  };

  const sessionId = (): string | undefined => session;
  const forgetOptions = () => optionEpoch.set(chat, (optionEpoch.get(chat) ?? 0) + 1);

  const start = (started: AcpSession, init?: AcpInitialize | null): void => {
    const given: Json = isRecord(started) ? started : {};
    const id = words(given.sessionId);
    if (id !== undefined) {
      forgetOptions();
      session = id;
    }
    if (given.configOptions != null || given.modes != null) {
      modes = given.modes != null;
      configIds = new Set(acpOptions(started.configOptions).map((option) => option.id));
    }
    const prompts =
      isRecord(init) && isRecord(init.agentCapabilities) ? init.agentCapabilities.promptCapabilities : null;
    if (isRecord(init)) capabilities = isRecord(prompts) ? (prompts as AcpPromptCapabilities) : null;
    store.update((state) => acpSession(state, isRecord(started) ? started : null, isRecord(init) ? init : null));
  };

  const sessionUpdate = (ctx: AcpContext<AcpSessionNotification> | AcpSessionNotification): void => {
    const { params: notification } = unwrap<AcpSessionNotification>(ctx, "update");
    if (!isRecord(notification) || !isRecord(notification.update) || foreign(notification.sessionId)) return;
    const update: Json = notification.update;
    const variant = update.sessionUpdate;
    let held: AcpChunk[] = [];
    const turn = store.get().turns[0];
    const echo = turn === undefined ? undefined : echoes.get(turn);
    if (turn !== undefined && echo) {
      const chunk = acpChunk(notification);
      if (chunk?.kind === "user" && chunk.parentToolCallId === undefined) {
        if (continues(echo, chunk)) {
          // the agent's copy of what the transcript already shows
          echo.held.push(chunk);
          if (echo.index >= echo.parts.length) echoes.delete(turn);
          return;
        }
        // not the prompt after all: what was held back is somebody's message, and so is this
        echoes.delete(turn);
        held = echo.held;
      } else if (chunk || (typeof variant === "string" && Object.hasOwn(AGENT_OUTPUT, variant))) echoes.delete(turn);
    }
    if (variant === "config_option_update" && Array.isArray(update.configOptions))
      configIds = new Set(acpOptions(update.configOptions).map((option) => option.id));
    store.update((state) =>
      acpUpdate(
        held.reduce((s, c) => appendChunk(s, "user", c.part, { messageId: c.messageId }), state),
        notification,
      ),
    );
  };

  /** Waits for a question and gives the response of its request. */
  const respond = <Response>(
    method: string,
    question: ChatQuestionInput,
    asked: ChatAsked,
    requestId: string | number | null | undefined,
    fallback: Response,
    ended?: (accepted: boolean) => void,
  ): Promise<Response> => {
    if (requestId != null) requests.set(asked.id, requestId);
    return asked.then((result) => {
      requests.delete(asked.id);
      ended?.(result.type === "accept");
      return (acpAnswer(method, question.ask, result) as Response | null) ?? fallback;
    });
  };

  const requestPermission = (
    ctx: AcpContext<AcpPermissionRequest> | AcpPermissionRequest,
  ): Promise<AcpPermissionResponse> => {
    const { params, requestId, signal } = unwrap<AcpPermissionRequest>(ctx, "toolCall", "options");
    if (isRecord(params) && foreign(params.sessionId)) return Promise.reject(refuse(INVALID_PARAMS, OTHER_SESSION));
    endEcho();
    // the request's tool call is a patch: it goes into the transcript first, so the question can point at the tool
    const { state, question } = acpPermission(store.get(), params);
    store.update(() => state);
    const asked = store.ask(question, { signal });
    return respond<AcpPermissionResponse>(PERMISSION, question, asked, requestId, {
      outcome: { outcome: "cancelled" },
    });
  };

  const elicit = (ctx: AcpContext<AcpElicitationRequest> | AcpElicitationRequest): Promise<AcpElicitationResponse> => {
    const { params, requestId, signal } = unwrap<AcpElicitationRequest>(ctx, "mode");
    const given: Json = isRecord(params) ? params : {};
    if (foreign(given.sessionId)) return Promise.reject(refuse(INVALID_PARAMS, OTHER_SESSION));
    // an elicitation that names no session belongs to a request, not to a turn: Stop and the end of a turn leave it
    const inSession = words(given.sessionId) !== undefined;
    if (inSession) endEcho();
    const question = acpElicitation(store.get(), params, { otherField });
    const asked = store.ask(question, inSession ? { signal } : { signal, turn: null });
    const page = question.ask.type === "url" ? words(given.elicitationId) : undefined;
    if (page !== undefined) pages.set(page, asked.id);
    return respond<AcpElicitationResponse>(
      ELICITATION,
      question,
      asked,
      requestId,
      { action: "cancel" },
      (accepted) => {
        // only a page the reader agreed to open can still report that it is finished
        if (page !== undefined && !accepted && pages.get(page) === asked.id) pages.delete(page);
      },
    );
  };

  const elicitationComplete = (ctx: AcpContext<AcpElicitationComplete> | AcpElicitationComplete): void => {
    const { params } = unwrap<AcpElicitationComplete>(ctx, "elicitationId");
    const page = isRecord(params) ? words(params.elicitationId) : undefined;
    const question = page === undefined ? undefined : pages.get(page);
    if (page === undefined || question === undefined) return;
    pages.delete(page);
    store.complete(question);
  };

  const withdrawRequest = (requestId: string | number): boolean => {
    let found = false;
    for (const [question, id] of [...requests]) if (id === requestId && store.withdraw(question)) found = true;
    return found;
  };

  const startTurn = (parts: ChatPart[]): number => {
    const turn = store.startTurn(parts);
    const state = store.get();
    const message = state.items[state.items.length - 1];
    if (message?.kind === "message" && message.turn === turn && message.local)
      echoes.set(turn, { parts: message.parts, index: 0, offset: 0, held: [] });
    return turn;
  };

  const endTurn: ChatStore["endTurn"] = (turn, end) => {
    echoes.delete(turn);
    store.endTurn(turn, end);
  };

  const prompt = async (text: string, send: AcpSend, attachments: ChatPart[] = []): Promise<void> => {
    const said = typeof text === "string" ? text : "";
    const given: unknown[] = (Array.isArray(attachments) ? attachments : []).filter((part) => !blankText(part));
    // a part without what its kind needs is neither shown nor sent, and the reader is told like for any other
    const extra = given.filter(soundPart);
    const parts: ChatPart[] = said === "" ? extra : [{ type: "text", text: said }, ...extra];
    if (parts.length === 0 && given.length === 0) return;
    const blocks = acpPrompt(said, extra, capabilities);
    const unsent = (): void => store.update((state) => addNotice(state, { status: "blocked", title: NOT_SENT }));
    // nothing the agent would take: no turn, only the reason
    if (blocks.length === 0) return unsent();
    const turn = startTurn(parts);
    if (blocks.length < parts.length || extra.length < given.length) unsent();
    let result: AcpPromptResponse | { error: unknown } | null | undefined | void;
    try {
      result = await send(blocks);
    } catch (error) {
      result = { error };
    }
    endTurn(turn, acpEnd(result ?? null));
  };

  const setOption = (id: string, value: string | boolean): AcpOptionRequest | null => {
    const option = store.get().options.find((candidate) => candidate.id === id);
    if (!option) return null;
    const legacy = modes && option.kind === "select" && option.category === "mode" && !configIds.has(option.id);
    const request = acpSetOption(option, value, session ?? "", legacy);
    if (!request) return null;
    store.update((state) => ({
      ...state,
      options: state.options.map((o) => (o.id === id ? ({ ...o, value } as ChatOption) : o)),
    }));
    return session === undefined ? null : request;
  };

  const forget = (): void => {
    forgetOptions();
    echoes.clear();
    pages.clear();
  };

  const chat: AcpChat = {
    ...store,
    startTurn,
    endTurn,
    close: (reason) => {
      forget();
      store.close(reason);
    },
    reset: (initial) => {
      forget();
      session = undefined;
      capabilities = null;
      modes = false;
      configIds = new Set();
      store.reset(initial);
    },
    sessionId,
    start,
    sessionUpdate,
    requestPermission,
    elicit,
    elicitationComplete,
    withdrawRequest,
    prompt,
    setOption,
  };
  return chat;
}

/**
 * Wires a chat to a connection: `port` is anything with `request` and `notify` (the SDK's `connection.agent`).
 * `send` runs a turn over `session/prompt`. `stop` cancels the open questions (so every pending permission request
 * is answered `cancelled`) and sends the `session/cancel` notification; the turn ends when the agent answers the
 * prompt. `setOption` sets the option at once, sends `session/set_config_option` or `session/set_mode`, and takes the
 * options the agent answers with; when the agent refuses, the value it last agreed to comes back with a failed
 * notice.
 */
export function connectAcpChat(chat: AcpChat, port: AcpPort): AcpChatLink {
  /** Session and option → the value the agent last agreed to and the values asked for since, oldest first. In-flight changes only. */
  const changes = new Map<string, { agreed: string | boolean; asked: (string | boolean)[] }>();
  return {
    send: (text, attachments) =>
      chat.prompt(
        text,
        (prompt) => {
          const sessionId = chat.sessionId();
          if (sessionId === undefined) throw new Error(NO_SESSION);
          return port.request("session/prompt", { sessionId, prompt }) as Promise<AcpPromptResponse>;
        },
        attachments,
      ),
    stop: () => {
      chat.stop();
      const sessionId = chat.sessionId();
      if (sessionId === undefined) return;
      try {
        // a notification has no answer: one that cannot be written means the connection is gone, which `close` reports
        Promise.resolve(port.notify("session/cancel", { sessionId })).catch(() => undefined);
      } catch {
        // as above
      }
    },
    setOption: async (id, value) => {
      const epoch = optionEpoch.get(chat);
      const option = chat.get().options.find((candidate) => candidate.id === id);
      const request = chat.setOption(id, value);
      if (!option || !request) return;
      const current = () => optionEpoch.get(chat) === epoch && chat.sessionId() === request.params.sessionId;
      const key = JSON.stringify([epoch, request.params.sessionId, id]);
      const change = changes.get(key) ?? { agreed: option.value, asked: [] };
      changes.set(key, change);
      change.asked.push(value);
      let inFlight = true;
      const settled = (): void => {
        if (!inFlight) return;
        inFlight = false;
        change.asked.splice(change.asked.indexOf(value), 1);
        if (change.asked.length === 0) changes.delete(key);
      };
      try {
        const response = await port.request(request.method, request.params);
        change.agreed = value;
        settled();
        if (!current()) return;
        const configOptions = isRecord(response) ? response.configOptions : undefined;
        if (Array.isArray(configOptions))
          chat.sessionUpdate({
            sessionId: request.params.sessionId,
            update: { sessionUpdate: "config_option_update", configOptions },
          });
      } catch (error) {
        settled();
        // a refusal for a session the chat no longer shows says nothing about the one it shows now
        if (!current()) return;
        const end = acpEnd({ error });
        const detail = end.kind === "error" ? words(end.message) : undefined;
        // what the agent has now: the newest change it has not refused yet, else the last value it agreed to
        const back = change.asked.length > 0 ? change.asked[change.asked.length - 1] : change.agreed;
        chat.update((state) => {
          // only our own value is taken back: the agent may have set another one since
          const options = state.options.map((o) =>
            o.id === id && o.value === value ? ({ ...o, value: back } as ChatOption) : o,
          );
          return addNotice(
            { ...state, options },
            { status: "failed", title: `${option.label} ${NOT_CHANGED}`, ...(detail !== undefined && { detail }) },
          );
        });
      }
    },
  };
}
