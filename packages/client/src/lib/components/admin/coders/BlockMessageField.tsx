import { Textarea } from "@/components/ui/textarea";

/** What blocked coders are told, to edit: starts as the default text (contracts `DEFAULT_BLOCK_MESSAGE`). */
export function BlockMessageField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium">
      What blocked coders see
      <Textarea
        value={value}
        rows={3}
        maxLength={2000}
        className="text-sm font-normal"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
