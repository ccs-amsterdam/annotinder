import { MAX_COMMENT_LENGTH, optionLabel, type NominalOption } from "@annotinder/contracts";
import { Textarea } from "@/components/ui/textarea";
import type { SpanAnswer } from "@annotinder/contracts";
import type { SpanAnnotationState } from "../../context/spanAnnotation";
import { useCoderSettings } from "../../context/coderSettings";
import { getCodeBadgeStyle, getCodeButtonStyle } from "../../utils/color";
import { optionColor, optionLabelOf, spanSummary, truncateSpanText } from "../spanText";
import { ShortcutBadge } from "../ShortcutBadge";
import { Button } from "@/components/ui/button";
import { Trash2, Check, ArrowLeft, X } from "lucide-react";
import { useSpanEditActions, useSpanEditKeys, type SpanEditCallbacks } from "./useSpanEdit";

export interface SpanEditLabelProps extends SpanEditCallbacks {
  annotation: SpanAnnotationState;
  span: SpanAnswer;
  onBack?: () => void;
}

/**
 * Changing or deleting a span's label: the span (label and text), a button
 * per label (keys 1-9) and Delete (Del or Backspace). Without the callbacks,
 * each action closes the editor (clears the pending selection and focus).
 */
export function SpanEditLabel({ annotation, span, onBack, ...callbacks }: SpanEditLabelProps) {
  const { theme } = useCoderSettings();
  const isDark = theme === "dark";
  const actions = useSpanEditActions(annotation, span, callbacks);
  const labelKeys = useSpanEditKeys(annotation, actions);

  return (
    <div className="flex animate-in flex-col gap-2 fade-in slide-in-from-bottom-1">
      <div className="flex items-center justify-between gap-2">
        <EditedSpan annotation={annotation} span={span} isDark={isDark} onBack={onBack} />
        <button
          type="button"
          onClick={actions.cancel}
          className="relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
          title="Cancel (Esc)"
          aria-label="Cancel"
        >
          <X className="h-4 w-4" />
          <ShortcutBadge shortcut="Esc" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {annotation.options.map((c, idx) => (
          <LabelButton
            key={c.value}
            option={c}
            current={c.value === span.value}
            isDark={isDark}
            shortcut={labelKeys[idx]}
            onClick={() => actions.changeCode(c.value)}
          />
        ))}

        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="relative ml-auto h-8 shrink-0 cursor-pointer gap-1.5 px-3 text-xs shadow-xs"
          onClick={actions.remove}
          title="Delete this label (Del / Backspace)"
        >
          <ShortcutBadge shortcut="Del" />
          <Trash2 className="h-3.5 w-3.5" />
          <span>Delete</span>
        </Button>
      </div>
      {annotation.allowComments && (
        <Textarea
          aria-label="Comment on this span"
          maxLength={MAX_COMMENT_LENGTH}
          placeholder="A comment on this span (optional)"
          value={annotation.spans.find((s) => s.id === span.id)?.comment ?? ""}
          onChange={(e) => annotation.setSpanComment(span.id, e.target.value)}
          className="min-h-12 text-xs"
        />
      )}
    </div>
  );
}

/** The span being edited: its label, its text (and how many fragments), with Back to the labels list. */
function EditedSpan({
  annotation,
  span,
  isDark,
  onBack,
}: {
  annotation: SpanAnnotationState;
  span: SpanAnswer;
  isDark: boolean;
  onBack?: () => void;
}) {
  const summary = spanSummary(span.slices);
  const badgeStyle = getCodeBadgeStyle(optionColor(annotation.options, span.value), isDark);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="mr-1 flex shrink-0 cursor-pointer items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
          title="Back to labels"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back</span>
        </button>
      )}
      <span
        style={badgeStyle}
        className="inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-semibold"
      >
        {optionLabelOf(annotation.options, span.value)}
      </span>
      <span
        className="max-w-sm truncate font-serif text-xs text-foreground italic sm:max-w-md sm:text-sm"
        title={summary}
      >
        &ldquo;{truncateSpanText(summary, 55)}&rdquo;
      </span>
      {span.slices.length > 1 && (
        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          {span.slices.length} frags
        </span>
      )}
    </div>
  );
}

/** A label to change the span to; the `current` one is marked and can't be clicked. */
function LabelButton({
  option,
  current,
  isDark,
  shortcut,
  onClick,
}: {
  option: NominalOption;
  current: boolean;
  isDark: boolean;
  shortcut: string | null | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={current}
      className={`relative flex max-w-[180px] min-w-[95px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-md border px-3 py-1.5 text-xs font-semibold shadow-xs transition-all ${
        current ? "cursor-default opacity-90 shadow-sm ring-2 ring-foreground/60" : "hover:scale-105 active:scale-95"
      }`}
      style={getCodeButtonStyle(option.color, current, isDark)}
      onClick={onClick}
      title={current ? `Currently assigned: ${optionLabel(option)}` : `Change to ${optionLabel(option)}`}
    >
      {shortcut && <ShortcutBadge shortcut={shortcut} />}
      <span className="truncate">{optionLabel(option)}</span>
      {current && <Check className="ml-0.5 h-3.5 w-3.5 shrink-0 text-foreground" />}
    </button>
  );
}
