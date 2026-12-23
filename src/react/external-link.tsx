"use client";

import { type AnchorHTMLAttributes } from "react";
import { icon } from "../core/ui/icon";
import { EXTERNAL_LINK, externalLinkParts, isPlainClick, type ExternalLinkOptions } from "../core/ui/external-link";
import { render, type ReactProps } from "./view";

export type ExternalLinkProps = ReactProps<ExternalLinkOptions> &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
    /**
     * Opens the link in the app's own way (Electron's `shell.openExternal`, Tauri's opener) instead of the browser:
     * called with the checked target on an ordinary click. It stays a link, so a middle click or a new-tab click
     * and assistive technology still treat it as one.
     */
    onOpen?: (href: string) => void;
  };
/**
 * A link that leaves the page, with the `external` icon: a native `<a target="_blank" rel="noreferrer">`, its target
 * checked by `safeHref`. With no children it shows the address. A target `safeHref` refuses is shown as text.
 */
export function ExternalLink({ href, schemes, onOpen, className, children, onClick, ...props }: ExternalLinkProps) {
  const parts = externalLinkParts({ href, schemes }, onOpen !== undefined);
  const text = children ?? parts.text;
  if (parts.href === null)
    return (
      <span data-part="refused" className={EXTERNAL_LINK.refused(className)}>
        {text}
      </span>
    );
  const target = parts.href;
  return (
    <a
      target="_blank"
      rel="noreferrer"
      {...props}
      href={target}
      className={EXTERNAL_LINK.root(className)}
      onClick={(e) => {
        onClick?.(e);
        if (!onOpen || !isPlainClick(e.nativeEvent)) return;
        e.preventDefault();
        onOpen(target);
      }}
    >
      <span data-part="text" className={EXTERNAL_LINK.text}>
        {text}
      </span>
      {render(icon({ name: "external", class: EXTERNAL_LINK.icon }))}
      {/* a space first: the hint is read after the text as its own words */}
      <span className={EXTERNAL_LINK.hint}> {parts.hint}</span>
    </a>
  );
}
