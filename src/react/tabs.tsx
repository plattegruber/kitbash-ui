"use client";

import { useRef, type ReactNode } from "react";
import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type Key,
  type TabListProps as AriaTabListProps,
  type TabPanelProps as AriaTabPanelProps,
  type TabProps as AriaTabProps,
  type TabsProps as AriaTabsProps,
} from "react-aria-components";
import { TABS } from "../core/ui/tabs";

type ClassName<P> = Omit<P, "className"> & { className?: string };

// The props below are Kitbash's, the same in every shell. Anything else is passed on to React Aria Components.
export interface TabsProps extends ClassName<AriaTabsProps> {
  /** The id of the tab that is shown. Leave it out (or use `defaultSelected`) to let the tabs keep their own state. */
  selected?: string;
  /** The tab to start on when `selected` is not given. Default: the first enabled tab. */
  defaultSelected?: string;
  /** Called with the id of the tab that becomes current. */
  onChange?: (id: string) => void;
}
export function Tabs({ selected, defaultSelected, onChange, className, ...props }: TabsProps) {
  // React Aria reports every activation, also of the tab that is already current; `onChange` is for changes only.
  const chosen = selected ?? props.selectedKey;
  const initial = defaultSelected ?? props.defaultSelectedKey;
  const own = useRef<Key | null | undefined>(initial);
  return (
    <AriaTabs
      {...props}
      selectedKey={chosen}
      defaultSelectedKey={initial}
      onSelectionChange={(key) => {
        const was = chosen ?? own.current;
        own.current = key;
        if (key !== was) onChange?.(String(key));
        props.onSelectionChange?.(key);
      }}
      className={TABS.root(className)}
    />
  );
}

export type TabListProps<T extends object = object> = ClassName<AriaTabListProps<T>> & {
  /** Names the set of tabs for assistive technology. */
  label?: string;
};
export const TabList = <T extends object>({ label, className, ...props }: TabListProps<T>) => (
  <AriaTabList aria-label={label} {...props} className={TABS.list(className)} />
);

export interface TabProps extends ClassName<Omit<AriaTabProps, "children">> {
  /** Matches the `id` of the `TabPanel` it shows. */
  id: string;
  /** Cannot be chosen, and arrow keys skip it. */
  disabled?: boolean;
  children?: ReactNode;
}
export function Tab({ disabled, className, children, ...props }: TabProps) {
  // keyed by its id: where React reuses a Tab with another id (two layouts that each draw a Tabs in the same place),
  // React Aria gets a new item instead of an item whose id changed, which it refuses
  return (
    <AriaTab key={props.id} {...props} isDisabled={disabled ?? props.isDisabled} className={TABS.tab(className)}>
      {children}
      <span aria-hidden className={TABS.marker} />
    </AriaTab>
  );
}

export interface TabPanelProps extends ClassName<AriaTabPanelProps> {
  /** Matches the `id` of its `Tab`. */
  id: string;
}
export const TabPanel = ({ className, ...props }: TabPanelProps) => (
  <AriaTabPanel {...props} className={TABS.panel(className)} />
);
