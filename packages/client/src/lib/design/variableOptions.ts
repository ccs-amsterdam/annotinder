import type { AnyVariableType, OptionValue } from "@annotinder/contracts";

/** A question's options (with labels), if its answer type has any; undefined for numbers, text, spans and the like. */
export function optionsOf(variable: AnyVariableType | undefined): { value: OptionValue; label?: string }[] | undefined {
  return variable && "options" in variable && Array.isArray(variable.options) ? variable.options : undefined;
}
