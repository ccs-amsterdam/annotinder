import type { AnyVariableType } from "./variableTypes.js";
import { sameValue } from "./options.js";
import type { SimpleCall } from "./condition.js";
import { METHOD_TEXT, questionValues, specialKinds } from "./references.js";
import { own } from "../common.js";

/** Helper methods that compare by order: values match as they are, not as text. */
const ORDER_METHODS: ReadonlySet<string> = new Set(["gt", "gte", "lt", "lte", "between"]);

/**
 * What is wrong with the arguments of a helper call on this question (whose
 * method fits it): their number, and that they are its values (numeric: in
 * its range). Used by validation and the condition editor's rules.
 */
export function callArgumentProblems(
  variable: AnyVariableType,
  call: Pick<SimpleCall, "question" | "item" | "method" | "args">,
): string[] {
  const subject = call.item ? `"${call.question} › ${call.item}"` : `"${call.question}"`;
  const arity: Record<string, [number, number]> = {
    count: [0, 0],
    between: [2, 2],
    isAny: [1, Infinity],
    hasAny: [1, Infinity],
    hasAll: [1, Infinity],
  };
  const [min, max] = own(arity, call.method) ?? [1, 1];
  if (call.args.length < min || call.args.length > max) {
    if (max === 0) return [`"${METHOD_TEXT[call.method]}" takes no values`];
    const n = min === max ? `${min}` : `at least ${min}`;
    return [`"${METHOD_TEXT[call.method]}" needs ${n} value${max > 1 && min > 1 ? "s" : ""}`];
  }
  // A special answer's kind is a value too: `.is("dont_know")`
  const specials = specialKinds(variable);
  const isSpecial = (arg: unknown) => !ORDER_METHODS.has(call.method) && specials.includes(arg as never);
  // Options from data are each unit's: values can't be checked here
  if (variable.type === "nominal" && variable.optionsFrom) return [];
  if (variable.type === "numeric") {
    const range =
      variable.min !== undefined && variable.max !== undefined ? ` (${variable.min} to ${variable.max})` : "";
    return call.args.flatMap((arg) => {
      if (isSpecial(arg)) return [];
      if (typeof arg !== "number") return [`${JSON.stringify(arg)} is not a number, and ${subject} is numeric`];
      if ((variable.min !== undefined && arg < variable.min) || (variable.max !== undefined && arg > variable.max)) {
        return [`${arg} is outside the range of ${subject}${range}`];
      }
      return [];
    });
  }
  const values = questionValues(variable);
  if (!values) return [];
  return (
    call.args
      // `is(2)` matches the value "2"; order methods compare numbers only
      .filter((arg) => !isSpecial(arg))
      .filter((arg) => !values.some((v) => (ORDER_METHODS.has(call.method) ? v === arg : sameValue(v, arg))))
      .map(
        (arg) =>
          `${JSON.stringify(arg)} is not an answer option of ${subject} (${[...values, ...specials].map((v) => JSON.stringify(v)).join(", ")})`,
      )
  );
}
