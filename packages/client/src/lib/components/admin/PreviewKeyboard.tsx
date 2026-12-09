import { useMemo, useState, type ReactNode } from "react";
import { KeyController } from "../../keyboard/controller";
import { KeyboardContext } from "../../keyboard/context";
import { MAPPINGS, mappingById, type MappingId } from "../../keyboard/mappings";

/**
 * The editor preview's shortcut style: the badges on answers show the keys
 * of the style chosen here. The preview takes no keys (no listener).
 */
export function usePreviewKeyboard() {
  const [id, setId] = useState<MappingId>("numbers");
  const controller = useMemo(() => new KeyController(), []);
  const value = useMemo(() => ({ controller, mapping: mappingById(id) }), [controller, id]);
  const select = (
    <select
      aria-label="Shortcut style"
      title="The keys coders see with this shortcut style"
      className="h-6 rounded-md border border-input bg-background px-1 text-[11px] font-normal"
      value={id}
      onChange={(e) => setId(e.target.value as MappingId)}
    >
      {MAPPINGS.map((m) => (
        <option key={m.id} value={m.id}>
          Keys: {m.name}
        </option>
      ))}
    </select>
  );
  const provide = (children: ReactNode) => (
    <KeyboardContext.Provider value={value}>{children}</KeyboardContext.Provider>
  );
  return { select, provide };
}
