<script lang="ts">
  // One row of a checklist: a checkbox, a title that may be a link, a detail line, a figure and one action. What a
  // native checkbox takes (name, disabled, defaultChecked) goes to the checkbox; `checked` can be bound.
  import type { Snippet } from "svelte";
  import type { HTMLInputAttributes } from "svelte/elements";
  import { CHECK_ITEM, checkItemHref, checkItemIds, type CheckItemOptions } from "../core/ui/check-item";
  import { isPlainClick } from "../core/ui/external-link";
  import { CHECKBOX, joinIds } from "../core/ui/field";

  interface Props
    extends
      CheckItemOptions,
      Omit<HTMLInputAttributes, "class" | "type" | "checked" | "title" | "value" | "children" | "onchange"> {
    checked?: boolean;
    onChange?: (checked: boolean) => void;
    /** Opens the title's link in the app's own way (a router): called with the target on an ordinary click. */
    onOpen?: (href: string) => void;
    /** The row's one action, at its end: a `Button` with `size="sm"`, a `Menu`. */
    children?: Snippet;
  }
  let {
    title,
    href,
    schemes,
    detail,
    value,
    checked = $bindable(),
    onChange,
    onOpen,
    class: className,
    children,
    ...rest
  }: Props = $props();
  const base = $props.id();
  const ids = checkItemIds(base);
  const target = $derived(checkItemHref({ href, schemes }));
  const control = $derived(rest.id ?? ids.control);
</script>

<div class={CHECK_ITEM.root(className)}>
  <span class={CHECK_ITEM.check}>
    <input
      aria-labelledby={ids.title}
      {...rest}
      id={control}
      type="checkbox"
      data-part="check"
      aria-describedby={joinIds(rest["aria-describedby"], detail && ids.detail)}
      class={CHECKBOX.input}
      bind:checked={() => checked ?? !!rest.defaultChecked, (v) => (checked = v)}
      onchange={(e) => onChange?.(e.currentTarget.checked)}
    />
    <span class={CHECKBOX.box}>
      <svg viewBox="0 0 12 12" aria-hidden="true" class="size-3">
        <path d={CHECKBOX.markPath} fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </span>
  </span>
  <div class={CHECK_ITEM.body}>
    {#if target === null}
      <label id={ids.title} for={control} data-part="title" class={CHECK_ITEM.title(false)}>{title}</label>
    {:else}
      <a
        id={ids.title}
        href={target}
        data-part="title"
        class={CHECK_ITEM.title(true)}
        onclick={(e) => {
          if (!onOpen || !isPlainClick(e) || target === null) return;
          e.preventDefault();
          onOpen(target);
        }}
      >
        {title}
      </a>
    {/if}
    {#if detail}<span id={ids.detail} data-part="detail" class={CHECK_ITEM.detail}>{detail}</span>{/if}
  </div>
  {#if value}<span data-part="value" class={CHECK_ITEM.value}>{value}</span>{/if}
  {#if children}<div data-part="action" class={CHECK_ITEM.action}>{@render children()}</div>{/if}
</div>
