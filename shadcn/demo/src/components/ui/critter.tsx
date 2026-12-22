import {
  critter,
  type CritterProps as CritterDrawingProps,
} from "@/lib/kitbash/critter/critter"
import { render } from "@/lib/kitbash/render"

type CritterProps = Omit<CritterDrawingProps, "class"> & {
  className?: string
}

/**
 * A worker drawn from its name: the same name is always the same critter.
 * `status` lights its lamp, `pose` is any word for what it is doing.
 */
function Critter({ className, ...props }: CritterProps) {
  return render(critter({ ...props, class: className }))
}

export { Critter, type CritterProps }
