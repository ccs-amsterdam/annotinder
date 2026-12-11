import { Moon, Sun } from "lucide-react";
import { useCoderSettings } from "../../../context/coderSettings";

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

/** The coder's choice of light or dark, in the user menu's settings. */
export function ThemeSettings() {
  // A study may show one theme for everyone
  const { theme, setTheme, themeLocked } = useCoderSettings();
  return (
    <section className="space-y-1.5">
      <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Appearance</h4>
      {themeLocked && (
        <p className="text-[11px] leading-tight text-muted-foreground">This study is shown {theme} for everyone.</p>
      )}
      <div className={`grid grid-cols-2 gap-1.5 ${themeLocked ? "hidden" : ""}`}>
        {THEMES.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => setTheme(value)}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              theme === value
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-muted/40 text-foreground hover:bg-muted"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
