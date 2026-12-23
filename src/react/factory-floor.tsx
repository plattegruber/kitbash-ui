"use client";

import { factoryFloor, type FactoryFloorProps as CoreFactoryFloorProps } from "../core/iso/factory-floor";
import type { SelectHandlers } from "../core/ui/selectable";
import { IsoScene } from "./iso-scene";
import type { ReactProps } from "./view";

export type FactoryFloorProps = ReactProps<Omit<CoreFactoryFloorProps, "selectable">> & SelectHandlers;
/** A whole production line drawn from a `stations` array. With `onSelect`, stations and items are buttons. */
export function FactoryFloor({ className, onSelect, ...props }: FactoryFloorProps) {
  return <IsoScene {...factoryFloor({ ...props, selectable: !!onSelect })} onSelect={onSelect} className={className} />;
}
