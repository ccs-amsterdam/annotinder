import type { ComponentProps } from "react";
import { cn } from "cn";

/** A row's checkbox, or the one above the list (`indeterminate`: some are selected, not all). */
export function SelectBox({
  indeterminate = false,
  className,
  ...props
}: ComponentProps<"input"> & { indeterminate?: boolean }) {
  return (
    <input
      type="checkbox"
      ref={(box) => {
        if (box) box.indeterminate = indeterminate;
      }}
      className={cn("size-4 cursor-pointer align-middle accent-primary", className)}
      {...props}
    />
  );
}
