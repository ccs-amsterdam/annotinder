import type { ReactNode } from "react";
import { cn } from "cn";
import { ITEM_TYPES } from "./itemTypes";
import { Knot } from "./TreeRow";

/** The two kinds of block, side by side: their main differences. */
const KINDS = [
  { type: "unit_loop", points: ["Annotation questions and tasks", "Asked for every unit", "Content analysis", "Mix in practise and test units"] },
  { type: "coder_block", points: ["Survey questions and random groups", "Asked once per coder", "Surveys and Experiments", "Explain things and ask consent"] },
] as const;


function B({ children, type }: { children: ReactNode; type?: keyof typeof ITEM_TYPES }) {
  const colorClass = type ? ITEM_TYPES[type].nameClass : "text-foreground";
  return <b className={`font-medium ${colorClass}`}>{children}</b>;
}

/**
 * A design without blocks (an editable one): the two kinds of block, and
 * how to add one yourself from the Start row's menu (no button that adds
 * it: doing it shows how).
 */
export function EmptyDesign() {
  return (
    <section aria-label="Start designing" className="mx-2 mt-16 flex flex-col gap-3 text-sm">
      <p className="text-muted-foreground">

        AnnoTinder studies can have multiple <B type="unit_loop">unit</B> and <B type="coder_block">coder</B> blocks.
        Depending on your study, you may just need one.
        A <B type="unit_loop">content analysis</B> with calibrated coders just needs a <B type="unit_loop">unit block</B>.
        A <B type='coder_block'>coder block</B> is for <B type="coder_block">surveys and experiments</B>.
        Combine them for complex cross-nested studied.
      </p>
      {/*<div className="grid grid-cols-2 gap-2">
        {KINDS.map(({ type, points }) => {
          const { icon, color, knotClass, nameClass, label } = ITEM_TYPES[type];
          return (
            <div key={type} className="rounded-lg border border-border bg-card p-3 shadow-xs">
              <div className="mb-1.5 flex items-center gap-2">
                <Knot icon={icon} className={cn("h-6 w-6 shrink-0", knotClass)} iconClass={color} />
                <span className={nameClass}>{label}</span>
              </div>
              <ul className="list-disc pl-4 text-xs text-muted-foreground">
                {points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>*/}
      <BlocksVenn />
      <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 font-medium text-foreground">
        To add your first block, open the menu <Key>⋯</Key> on the <b>Start</b> row or <Key>right-click</Key> it </p>
    </section>
  );
}


/** A button named in the instructions, drawn like one. */
function Key({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-5 items-center rounded border border-border bg-card px-1.5 align-middle text-xs font-medium shadow-xs">
      {children}
    </span>
  );
}

/** The two kinds of block as overlapping ovals: what each is for, and what they give together. */
const VENN = {
  unit: ["Content analysis", "What coders see"],
  coder: ["Surveys and experiments", "Who coders are"],
  both: [ "Cross-nested analysis of interpretations"],
};

function BlocksVenn() {
  const unit = ITEM_TYPES.unit_loop;
  const coder = ITEM_TYPES.coder_block;
  return (
    <figure aria-label="The two kinds of block, and what they give together" className="relative mx-auto aspect-[52/24] w-full max-w-[520px]">
      <svg viewBox="0 0 520 240" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <ellipse cx="170" cy="120" rx="160" ry="112" fill="var(--wood)" fillOpacity="0.09" stroke="var(--wood)" strokeOpacity="0.45" strokeWidth="1.5" />
        <ellipse cx="350" cy="120" rx="160" ry="112" fill="var(--leaf)" fillOpacity="0.14" stroke="var(--leaf)" strokeOpacity="0.6" strokeWidth="1.5" />
      </svg>
      <VennPart className="left-[5%] w-[30%]" knot={unit} label={unit.label} points={VENN.unit} />
      <VennPart className="left-[39.5%] w-[21%]" label="" points={VENN.both} />
      <VennPart className="right-[5%] w-[30%]" knot={coder} label={coder.label} points={VENN.coder} />
    </figure>
  );
}

function VennPart({
  className,
  knot,
  label,
  points,
}: {
  className: string;
  knot?: (typeof ITEM_TYPES)[keyof typeof ITEM_TYPES];
  label: string;
  points: string[];
}) {
  return (
    <div className={cn("absolute inset-y-0 flex flex-col items-center justify-center gap-1 text-center", className)}>
      <div className="flex items-center gap-1.5">
        {knot && <Knot icon={knot.icon} className={cn("static h-5 w-5 shrink-0 transform-none", knot.knotClass)} iconClass={knot.color} />}
        <span className={cn("text-sm", knot ? knot.nameClass : "font-semibold text-foreground")}>{label}</span>
      </div>
      <ul className="text-xs leading-snug text-muted-foreground">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </div>
  );
}
