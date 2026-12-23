"use client";

import { useRef } from "react";
import {
  arrivalOrder,
  factoryFloor,
  type FactoryFloorProps as CoreFactoryFloorProps,
  type FloorItem,
} from "../core/iso/factory-floor";
import type { SelectHandlers } from "../core/ui/selectable";
import { IsoScene } from "./iso-scene";
import type { ReactProps } from "./view";

export type FactoryFloorProps = ReactProps<Omit<CoreFactoryFloorProps, "selectable">> & SelectHandlers;
/** A whole production line drawn from a `stations` array. With `onSelect`, stations and items are buttons. */
export function FactoryFloor({ className, onSelect, ...props }: FactoryFloorProps) {
  // the items in order of arrival at their stations, from one render to the next
  const order = useRef<FloorItem[]>(undefined);
  const items = (order.current = props.items && arrivalOrder(props.items, order.current));
  return (
    <IsoScene
      {...factoryFloor({ ...props, items, selectable: !!onSelect })}
      onSelect={onSelect}
      className={className}
    />
  );
}
