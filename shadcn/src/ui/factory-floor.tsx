"use client"

import * as React from "react"

import {
  factoryFloor,
  type FactoryFloorProps as FactoryFloorDrawingProps,
  type FloorItem,
  type FloorStation,
} from "@/lib/kitbash/iso/factory-floor"
import { attachMotion } from "@/lib/kitbash/iso/motion"
import { isoScene, type IsoSceneProps } from "@/lib/kitbash/iso/scene"
import { render } from "@/lib/kitbash/render"
import { attachSelect } from "@/lib/kitbash/ui/selectable"
import { reuse, type VNode } from "@/lib/kitbash/vnode"

type SceneProps = Omit<IsoSceneProps, "class" | "selectable"> & {
  className?: string
  /** With this, everything selectable is a button that reports its id. */
  onSelect?: (id: string) => void
}

/** An isometric scene made of parts, in any order: `isoFloor()`, `isoStation()`… */
function FactoryScene({ className, onSelect, ...props }: SceneProps) {
  const id = React.useId()
  const ref = React.useRef<HTMLDivElement>(null)
  const last = React.useRef<VNode>(undefined)
  const select = React.useRef(onSelect)
  React.useLayoutEffect(() => {
    select.current = onSelect
  })
  React.useLayoutEffect(
    () =>
      attachSelect(ref.current!, { onSelect: (id) => select.current?.(id) }),
    []
  )
  React.useLayoutEffect(() => attachMotion(ref.current!), [])

  // what did not change since the last render keeps its elements
  last.current = reuse(
    last.current,
    isoScene({ ...props, selectable: !!onSelect, class: className }, `kb${id}`)
  )

  return (
    <div ref={ref} data-slot="factory-floor" className="contents">
      {render(last.current)}
    </div>
  )
}

type FactoryFloorProps = Omit<
  FactoryFloorDrawingProps,
  "class" | "selectable"
> &
  Pick<SceneProps, "className" | "onSelect">

/**
 * A production line drawn from data. Give it stations and work items; change an
 * item's `at` and its crate rides the belt to the next machine.
 */
function FactoryFloor({ className, onSelect, ...props }: FactoryFloorProps) {
  return (
    <FactoryScene
      {...factoryFloor({ ...props, selectable: !!onSelect })}
      onSelect={onSelect}
      className={className}
    />
  )
}

export {
  FactoryFloor,
  FactoryScene,
  type FactoryFloorProps,
  type FloorItem,
  type FloorStation,
}
