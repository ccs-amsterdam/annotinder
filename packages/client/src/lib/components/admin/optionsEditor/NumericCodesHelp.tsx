import { HelpButton } from "../../../help/HelpButton";

/** For nominal questions (ordinal ones have "Custom values"): values can be numbers, e.g. an existing codebook's codes. */
export function NumericCodesHelp() {
  return (
    <HelpButton text="Numeric values" label="Numeric values" align="end" topic="nominal-and-ordinal#numeric-values">
      <p>Values of nominal answers are text, but can use numbers if you prefer labeled numeric values:</p>
      <div className="family-mono grid grid-cols-[4rem_1fr] text-[11px] text-primary/80">
        <div className="font-bold">Label</div>
        <div className="font-bold">Value</div>
        <div>Politics</div>
        <div>1</div>
        <div>Economy</div>
        <div>2</div>
        <div>Other</div>
        <div>999</div>
      </div>
      <p>If all values are numbers, the variable is automatically exported as numeric type.</p>
    </HelpButton>
  );
}
