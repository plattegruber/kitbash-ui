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
import { TABS, type TabListOptions, type TabOptions, type TabPanelOptions, type TabsOptions } from "../core/ui/tabs";
import { type ReactProps } from "./view";

/** React Aria Components' own props, passed through as they are: React's alone, not part of the shared surface. */
type Aria<P, Own extends PropertyKey = never> = Omit<P, "className" | Own>;

/**
 * The shared props are `TabsOptions` (`selected`, `defaultSelected`, `onChange`, `className`) and `children`. React
 * also forwards every other React Aria Components `Tabs` prop (`orientation`, `keyboardActivation`, `selectedKey` …).
 */
export interface TabsProps extends ReactProps<TabsOptions>, Aria<AriaTabsProps> {}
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

/** The shared props are `TabListOptions`; React also forwards other React Aria Components `TabList` props. */
export type TabListProps<T extends object = object> = ReactProps<TabListOptions> & Aria<AriaTabListProps<T>>;
export const TabList = <T extends object>({ label, className, ...props }: TabListProps<T>) => (
  <AriaTabList aria-label={label} {...props} className={TABS.list(className)} />
);

/** The shared props are `TabOptions`; React also forwards other React Aria Components `Tab` props. */
export interface TabProps extends ReactProps<TabOptions>, Aria<AriaTabProps, "children" | "id"> {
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

/** The shared props are `TabPanelOptions`; React also forwards other React Aria Components `TabPanel` props. */
export interface TabPanelProps extends ReactProps<TabPanelOptions>, Aria<AriaTabPanelProps, "id"> {}
export const TabPanel = ({ className, ...props }: TabPanelProps) => (
  <AriaTabPanel {...props} className={TABS.panel(className)} />
);
