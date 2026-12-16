/**
 * A scripted agent for the chat on the docs pages, the demo app and the end-to-end script. It plays `chat-sim.json`
 * (one session, as the messages cross the wire) into a `createAcpChat()` store through the store's own handlers, and
 * it is the other end of `connectAcpChat()`: the page sends, stops and sets options exactly as it would over a real
 * connection. A question stops the script until the reader has answered it, and what the agent goes on to do depends
 * on the answer.
 */
import {
  connectAcpChat,
  createAcpChat,
  type AcpChat,
  type AcpChatLink,
  type AcpConfigOption,
  type AcpElicitationComplete,
  type AcpElicitationRequest,
  type AcpInitialize,
  type AcpPermissionRequest,
  type AcpPort,
  type AcpPromptResponse,
  type AcpSession,
  type AcpSessionNotification,
  type ChatSource,
} from "@/core";
import session from "./chat-sim.json";

/** One message of the script. Which fields it has depends on `method`: see `about` in `chat-sim.json`. */
export interface ChatSimStep {
  /** The agent's pause before this message, in milliseconds. */
  after?: number;
  /** `session/update`, `session/request_permission`, `elicitation/create`, `elicitation/complete`, or `session/prompt` (the response that ends the turn). */
  method: string;
  /** The params of a notification or of a request the agent makes. */
  params?: unknown;
  /** The result of `session/prompt`: with it the turn ends here. */
  result?: AcpPromptResponse;
  /** The name the answer to this request is kept under, for `when`. */
  as?: string;
  /** Sent only if every answer named here is one of those listed: an option's id, an elicitation's action, or `cancelled`. */
  when?: Record<string, string[] | undefined>;
}

export interface ChatSimScript {
  /** What the file is, for whoever opens it. */
  about?: string;
  /** The response to `initialize`. */
  initialize: AcpInitialize;
  /** The response to `session/new`. */
  session: AcpSession;
  /** The request the page sends to start the session. */
  prompt: { method: string; params: { sessionId: string; prompt: { type: string; text: string }[] } };
  /** What the agent sends for the first prompt of a session. */
  turn: ChatSimStep[];
  /** What it sends for any later prompt. */
  reply: ChatSimStep[];
}

/** The session the docs pages play. */
export const CHAT_SIM_SCRIPT: ChatSimScript = session;

/** Something the agent's side received from the page. */
export interface ChatSimFrame {
  /** `request` and `notification` are the page's own; `response` answers a request the agent made. */
  kind: "request" | "notification" | "response";
  method: string;
  /** The params of a request or notification, or the result of a response. */
  body: unknown;
}

/** How the agent's pauses are made. Hand in your own to run the script without waiting. */
export interface ChatSimTimer {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface ChatSimOptions {
  script?: ChatSimScript;
  /** Every pause of the script is multiplied by this. Default 1; 0 plays it as fast as the page draws. */
  pace?: number;
  /** Default: `setTimeout` and `clearTimeout`. */
  timer?: ChatSimTimer;
}

export interface ChatSim {
  /** The store the session plays into. Feed it your own ACP messages as well: `chat.sessionUpdate(…)`, `chat.elicit(…)`. */
  chat: AcpChat;
  /** What the page calls: `send`, `stop`, `setOption`. */
  link: AcpChatLink;
  /** Everything the agent's side received in this session, oldest first: the same array until one is added. */
  received: ChatSource<ChatSimFrame[]>;
  /** Starts the session over and sends the script's opening prompt. Returns once that turn has ended. */
  restart(): Promise<void>;
  /** Ends the session: nothing is left running or waiting, and the chat is empty. `restart` starts a new one. */
  dispose(): void;
}

interface Turn {
  cancelled: boolean;
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const SYSTEM_TIMER: ChatSimTimer = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * The scripted agent and the chat it talks to. Nothing happens until `restart()`: then the session starts, the
 * opening prompt is sent and the script plays, waiting at each question for the reader. Stop (`link.stop()`) ends the
 * turn the way an agent does: the open questions come back cancelled, and the prompt is answered `cancelled`.
 */
export function createChatSim({
  script = CHAT_SIM_SCRIPT,
  pace = 1,
  timer = SYSTEM_TIMER,
}: ChatSimOptions = {}): ChatSim {
  const chat = createAcpChat();
  /** Counts sessions: a turn of an earlier one stops at its next step. */
  let run = 0;
  let prompts = 0;
  let options: AcpConfigOption[] = [];
  const turns = new Set<Turn>();
  /** The pauses in flight: each can be ended at once. */
  const pauses = new Set<() => void>();
  let frames: ChatSimFrame[] = [];
  const listeners = new Set<(frames: ChatSimFrame[]) => void>();

  const publish = (next: ChatSimFrame[]): void => {
    frames = next;
    for (const listener of [...listeners]) listener(frames);
  };
  const record = (kind: ChatSimFrame["kind"], method: string, body: unknown): void =>
    publish([...frames, { kind, method, body: copy(body ?? null) }]);

  const pause = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      let handle: unknown;
      const end = (): void => {
        if (!pauses.delete(end)) return;
        timer.clear(handle);
        resolve();
      };
      pauses.add(end);
      handle = timer.set(end, ms * pace);
    });
  /** Ends every turn in flight: their pauses are over, and each stops at the step it is on. */
  const cancel = (): void => {
    for (const turn of turns) turn.cancelled = true;
    for (const end of [...pauses]) end();
  };

  const wanted = (step: ChatSimStep, answers: Record<string, string>): boolean =>
    Object.entries(step.when ?? {}).every(([name, values]) => !values || values.includes(answers[name]));

  /** One step, as the agent sends it. A request waits for its answer and gives it back as one word. */
  const SEND: Record<string, (params: unknown) => Promise<string | void> | void> = {
    "session/update": (params) => {
      const update = isRecord(params) && isRecord(params.update) ? params.update : {};
      // the agent's own record of its mode follows what it announces
      if (update.sessionUpdate === "current_mode_update")
        options = options.map((option) =>
          option.category === "mode" ? { ...option, currentValue: String(update.currentModeId) } : option,
        );
      chat.sessionUpdate(params as AcpSessionNotification);
    },
    "session/request_permission": async (params) => {
      const session = run;
      const response = await chat.requestPermission(params as AcpPermissionRequest);
      if (session === run) record("response", "session/request_permission", response);
      return response.outcome.outcome === "selected" ? response.outcome.optionId : "cancelled";
    },
    "elicitation/create": async (params) => {
      const session = run;
      const response = await chat.elicit(params as AcpElicitationRequest);
      if (session === run) record("response", "elicitation/create", response);
      return response.action;
    },
    "elicitation/complete": (params) => chat.elicitationComplete(params as AcpElicitationComplete),
  };

  async function play(steps: ChatSimStep[], turn: Turn): Promise<AcpPromptResponse> {
    const session = run;
    const stopped = (): boolean => turn.cancelled || session !== run;
    const answers: Record<string, string> = {};
    for (const step of steps) {
      if (!wanted(step, answers)) continue;
      if (step.after) await pause(step.after);
      if (stopped()) break;
      if (step.method === "session/prompt") return step.result ?? { stopReason: "end_turn" };
      const answer = await SEND[step.method]?.(step.params);
      // a question that comes back cancelled means the reader stopped the turn, whether or not `session/cancel` follows
      if (answer === "cancelled" || answer === "cancel") turn.cancelled = true;
      if (stopped()) break;
      if (step.as !== undefined && typeof answer === "string") answers[step.as] = answer;
    }
    return { stopReason: turn.cancelled || session !== run ? "cancelled" : "end_turn" };
  }

  /** What the agent does with a request from the page. Anything else is answered with an empty result. */
  const REQUEST: Record<string, (params: Json) => Promise<unknown> | unknown> = {
    "session/prompt": async () => {
      const turn: Turn = { cancelled: false };
      turns.add(turn);
      try {
        return await play(prompts++ === 0 ? script.turn : script.reply, turn);
      } finally {
        turns.delete(turn);
      }
    },
    "session/set_config_option": (params) => {
      options = options.map((option) =>
        option.id === params.configId ? { ...option, currentValue: params.value as string | boolean } : option,
      );
      return { configOptions: copy(options) };
    },
    "session/set_mode": (params) => {
      options = options.map((option) =>
        option.category === "mode" ? { ...option, currentValue: String(params.modeId) } : option,
      );
      return {};
    },
  };
  const port: AcpPort = {
    request: async (method, params) => {
      record("request", method, params);
      return (await REQUEST[method]?.(isRecord(params) ? params : {})) ?? {};
    },
    notify: async (method, params) => {
      record("notification", method, params);
      if (method === "session/cancel") cancel();
    },
  };
  const link = connectAcpChat(chat, port);

  /** Whatever was running belongs to a session that is over. */
  const end = (): void => {
    run++;
    prompts = 0;
    cancel();
    chat.reset();
    publish([]);
  };

  return {
    chat,
    link,
    received: {
      get: () => frames,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    },
    restart: () => {
      end();
      options = copy(script.session.configOptions ?? []);
      chat.start(copy(script.session), copy(script.initialize));
      return link.send(script.prompt.params.prompt.map((block) => block.text).join("\n"));
    },
    dispose: end,
  };
}

let page: ChatSim | undefined;
/**
 * The one scripted agent of a page, made the first time it is asked for. `?pace=0.25` in the address plays it four
 * times as fast (0: as fast as the page draws). It is also `kitbashChatSim` in the console, for trying your own ACP
 * messages against the components: `kitbashChatSim.chat.elicit({ mode: "form", … })`.
 */
export function pageChatSim(): ChatSim {
  if (page) return page;
  const asked = Number(new URLSearchParams(globalThis.location?.search ?? "").get("pace") ?? "1");
  page = createChatSim({ pace: Number.isFinite(asked) && asked >= 0 ? asked : 1 });
  (globalThis as { kitbashChatSim?: ChatSim }).kitbashChatSim = page;
  return page;
}
