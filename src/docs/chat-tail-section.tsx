import { useEffect, useState } from "react";
import { CODE_INLINE_CLASS } from "@/core";
import { Badge, Button, Chat, CodeBlock, Icon, Panel, StatusLamp, useChat } from "@/react";
import {
  CHAT_TAIL_TEXT,
  CHAT_TAIL_WIRING,
  CHAT_TAIL_WIRING_REACT,
  dictationHint,
  pageChatTail,
  TRANSCRIBE_MS,
  TRANSCRIPT,
  withTranscript,
  type Dictation,
} from "./chat-tail";
import { CHAT_COMMANDS } from "./decide-samples";
import { Section } from "./parts";

/**
 * A chat without ACP: whole messages in, and a composer the app has extended. The one primary button of the section
 * is the chat's Send; the chip's remove button and Dictate are the app's own, and are not primary.
 */
export function ChatTailSection() {
  const tail = pageChatTail();
  const state = useChat(tail.chat);
  const [context, setContext] = useState(true);
  const [dictation, setDictation] = useState<Dictation>("idle");
  const [seconds, setSeconds] = useState(0);
  // the composer's text is the app's, so a transcript can be written into it
  const [draft, setDraft] = useState("");
  // the clock runs only while it records; the transcription ends by itself, and writes what it heard into the box
  useEffect(() => {
    if (dictation === "recording") {
      const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
      return () => clearInterval(timer);
    }
    if (dictation === "transcribing") {
      const timer = setTimeout(() => {
        setDraft((now) => withTranscript(now, TRANSCRIPT));
        setDictation("idle");
      }, TRANSCRIBE_MS);
      return () => clearTimeout(timer);
    }
  }, [dictation]);
  const dictate = () => {
    if (dictation === "recording") return setDictation("transcribing");
    setSeconds(0);
    setDictation("recording");
  };
  return (
    <Section id="chat-messages" code="06.1" title="Plain chat" lede={CHAT_TAIL_TEXT.lede}>
      <div className="grid gap-4 md:grid-cols-3">
        <Panel code="CW-01" title="Chat · whole messages" className="md:col-span-2">
          <div className="h-[32rem]">
            <Chat
              level={4}
              state={state}
              label={CHAT_TAIL_TEXT.label}
              draft={draft}
              onDraftChange={setDraft}
              commands={CHAT_COMMANDS}
              onSubmit={(text) => tail.send(text, context ? CHAT_TAIL_TEXT.context : undefined)}
              composerStart={
                context && (
                  <span className="inline-flex items-center">
                    <Badge>{CHAT_TAIL_TEXT.context}</Badge>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={CHAT_TAIL_TEXT.remove}
                      onClick={() => setContext(false)}
                    >
                      <Icon name="close" />
                    </Button>
                  </span>
                )
              }
              composerEnd={
                <>
                  {dictation === "recording" && <StatusLamp status="running" label="Recording" hideLabel />}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-pressed={dictation === "recording"}
                    pending={dictation === "transcribing"}
                    onClick={dictate}
                  >
                    <Icon name="mic" />
                    {CHAT_TAIL_TEXT.dictate}
                  </Button>
                </>
              }
              composerHint={dictationHint(dictation, seconds)}
            />
          </div>
        </Panel>
        <Panel code="CW-02" title="Wiring">
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-sm leading-6 text-ink-2">
              <code className={CODE_INLINE_CLASS}>upsertMessages</code> adds each message, or replaces the one with its
              id where it stands. The reader&apos;s own message is shown at once by{" "}
              <code className={CODE_INLINE_CLASS}>startTurn</code>, and confirmed, not repeated, when the poll brings it
              back. With no <code className={CODE_INLINE_CLASS}>onStop</code> there is no Stop.
            </p>
            <CodeBlock code={CHAT_TAIL_WIRING} title="tail.ts" language="ts" copy />
            <CodeBlock code={CHAT_TAIL_WIRING_REACT} title="WorkOrderChat.tsx" language="tsx" copy />
          </div>
        </Panel>
      </div>
    </Section>
  );
}
