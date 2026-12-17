import type { SelfSignUp } from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import { Input } from "@/components/ui/input";
import { Answer, Question } from "./RadioQuestion";
import { SetupQuestion } from "./SetupDialog";

// How coders come in, in the Coders page's setup: a team's self sign-up and
// the most coders (the study's `selfSignUp` and `maxCoders`).

/** A team's way of joining: only the coders added (null), or anyone who signs in on the link (`SelfSignUp`); undefined: not answered. */
export function JoinQuestion({
  value,
  onChange,
}: {
  value: SelfSignUp | null | undefined;
  onChange: (value: SelfSignUp | null) => void;
}) {
  const more = value ? (
    <label className="flex items-center gap-1.5 text-xs">
      with an email address at
      <Input
        aria-label="Email domain"
        className="h-8 w-40 text-xs"
        placeholder="any domain"
        value={value.emailDomain ?? ""}
        onChange={(e) => onChange({ emailDomain: e.target.value.trim() || null })}
      />
    </label>
  ) : null;
  return (
    <SetupQuestion more={more}>
      <Question
        title="Who can join?"
        help={
          <HelpButton label="About joining with the link">
            With the link open to anyone, whoever signs in on it and isn&apos;t a coder yet becomes one, with the
            address they sign in with. Units divided automatically: they start at once. Units you assign: they wait
            until you give them units. They count toward the most coders.
          </HelpButton>
        }
      >
        <Answer name="join" checked={value === null} onChoose={() => onChange(null)}>
          The coders I add
        </Answer>
        <Answer name="join" checked={!!value} onChoose={() => onChange({ emailDomain: null })}>
          Anyone with the link
        </Answer>
      </Question>
    </SetupQuestion>
  );
}

/** The most coders: of a team, coders who sign in; of a crowd, coders (then the link says the study is full). */
export function MaxCodersField({
  crowd,
  value,
  onChange,
}: {
  crowd: boolean;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="flex items-center gap-1.5">
      <span className="font-medium">At most</span>
      <Input
        type="number"
        min={1}
        aria-label="Most coders"
        className="h-8 w-24 text-xs"
        placeholder="no limit"
        value={value ?? ""}
        onChange={(e) => onChange(Number(e.target.value) > 0 ? Number(e.target.value) : null)}
      />
      {crowd ? "coders" : "coders who sign in"}
      <HelpButton label="About the most coders">
        {crowd
          ? "The study takes at most this many coders (the sample size); then the link says the study is full."
          : "At most this many coders, added by you or joined with the link."}
      </HelpButton>
    </label>
  );
}
