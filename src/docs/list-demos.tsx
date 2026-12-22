// Lists the reader edits in place, controls that share a row, text on a texture, and buttons on a Markdown fence. The
// Svelte docs draw the same samples (src/docs-svelte/ListDemos.svelte, CodeActions.svelte).
import { useState } from "react";
import { Button, CheckItem, Field, Input, ItemGroup, Markdown, Select, TagInput, TextureText } from "@/react";
import {
  checkRepo,
  CODE_ACTION_REPLY,
  HOUR_ITEMS,
  HOUR_PLACES,
  HOUR_UNITS,
  LIST_TEXT,
  REPOS,
  REPOS_DEFAULT,
} from "./list-samples";

export function ListDemos() {
  return (
    <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <Field label={LIST_TEXT.repos.label} hint={LIST_TEXT.repos.hint}>
          <TagInput name="repos" defaultValue={REPOS_DEFAULT} suggestions={REPOS} check={checkRepo} />
        </Field>
        <div className="flex flex-col gap-2">
          <span className="label text-ink-3">{LIST_TEXT.row.caption}</span>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={LIST_TEXT.row.from}>
              <Input width="auto" className="num w-20" defaultValue="09:00" />
            </Field>
            <Field label={LIST_TEXT.row.to}>
              <Select width="auto">
                {HOUR_UNITS.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </Select>
            </Field>
            <Field label={LIST_TEXT.row.unit}>
              <Select width="auto">
                {HOUR_PLACES.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <ItemGroup
          level={4}
          title={LIST_TEXT.hour.title}
          empty={LIST_TEXT.hour.empty}
          items={HOUR_ITEMS}
          itemKey={(it) => it.id}
          item={(it) => (
            <CheckItem title={it.title} href={it.href} detail={it.detail} value={it.value} defaultChecked={it.done}>
              <Button size="sm" variant="ghost" aria-label={`Skip: ${it.title}`}>
                Skip
              </Button>
            </CheckItem>
          )}
        />
        <div className="flex flex-col gap-2">
          <span className="label text-ink-3">{LIST_TEXT.texture.caption}</span>
          <div className="tx-dots flex min-w-0 items-baseline gap-2 rounded-sm border border-line bg-surface px-3 py-2 text-sm leading-5 text-ink-3">
            <span className="min-w-0 flex-1">
              <TextureText>{LIST_TEXT.texture.title}</TextureText>{" "}
              <TextureText className="text-xs text-ink-2">{LIST_TEXT.texture.detail}</TextureText>
            </span>
            <TextureText className="num text-xs">{LIST_TEXT.texture.time}</TextureText>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Content: a reply whose shell blocks can be run. The parser is the library's; the app only says which blocks. */
export function CodeActionsDemo() {
  const [ran, setRan] = useState("");
  return (
    <>
      <span className="label text-ink-3">{LIST_TEXT.code.caption}</span>
      <Markdown
        level={3}
        text={CODE_ACTION_REPLY}
        codeActions={(block) =>
          block.language === "sh" && [
            {
              label: LIST_TEXT.code.run,
              icon: "terminal",
              onAction: ({ code }) => setRan(code.replace(/\n/g, " && ")),
            },
          ]
        }
      />
      {ran && <span className="num text-xs text-ink-2">run("{ran}")</span>}
    </>
  );
}
