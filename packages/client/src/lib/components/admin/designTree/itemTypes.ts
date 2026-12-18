import {
  CircleDashed,
  ArrowLeftRight,
  CircleCheck,
  Grid3x3,
  Hash,
  Highlighter,
  HelpCircle,
  ListOrdered,
  GitBranch,
  LogOut,
  OctagonX,
  FileStack,
  FlaskConical,
  LayoutTemplate,
  Shuffle,
  Spline,
  Sprout,
  Tag,
  type LucideIcon,
  TextCursorInput,
  Users,
} from "lucide-react";
import type { AnyVariableType } from "@annotinder/contracts";
import type { ItemType, TreeNode } from "./utils";

// How each item type looks in the design tree. To tune the look, change the
// classes here: `color` is the icon's, `nameClass` the item's name's (font,
// weight, colour; a selected item is bold on top of it), `knotClass` the
// box of a block's and a layout's knot on the line, `containerClass` a
// block's card. Questions end in a leaf (`--leaf`); the lines are `--twig`
// and the card `--paper` (theme tokens in index.css, light and dark).

interface ItemTypeInfo {
  label: string;
  description: string;
  /** In a unit block, if it is called differently there (a question: an annotation question). */
  inLoop?: { label: string; description: string };
  icon: LucideIcon;
  /** The icon's classes (its colour). */
  color: string;
  /** The name's classes in the tree (font, weight, colour). */
  nameClass: string;
  /** The box of the item's knot on the line (a block's, a layout's). */
  knotClass?: string;
  /** The card holding a block and its items. */
  containerClass?: string;
}

export const ITEM_TYPES: Record<ItemType, ItemTypeInfo> = {
  coder_block: {
    label: "Coder block",
    description: "Ask survey questions and assign coders to groups",
    // In a filled knot, like a unit block's: the knot is the block's colour
    icon: Users,
    color: "text-leaf-foreground",
    nameClass: "font-semibold text-leaf-strong",
    knotClass: "rounded-[5px] bg-leaf",
    containerClass: "border-l-[1.5px] border-white/0",
  },
  branch: {
    label: "If/else branch",
    description: "Items only some coders get: if a condition holds (else the else items)",
    icon: GitBranch,
    color: "text-secondary-dark",
    nameClass: "font-medium",
  },
  question: {
    label: "Survey question",
    description: "A question each coder answers once",
    inLoop: { label: "Annotation question", description: "A question coders answer for each unit" },
    icon: HelpCircle,
    // The leaf's colour
    color: "text-leaf",
    // Questions are named like variables (topic, age): apart from loops, layouts and branches
    nameClass: "font-mono text-[13px] font-normal text-foreground/75",
  },
  experiment: {
    label: "Random groups",
    description: "Each coder is put in one of its groups, at random or balanced (never asked)",
    inLoop: { label: "Random groups", description: "Each unit a coder gets is put in one of its groups, at random" },
    icon: FlaskConical,
    color: "text-secondary-dark",
    nameClass: "font-mono text-[13px] font-normal text-foreground/75",
  },
  unit_loop: {
    label: "Unit block",
    description: "Ask questions about each unit",
    icon: FileStack,
    // In a filled knot: the knot is the loop's colour
    color: "text-wood-foreground",
    nameClass: "font-semibold text-wood",
    knotClass: "rounded-[5px] bg-wood",
    // No card: its items are on a line of their own (TreeList.tsx `LoopItems`)
    containerClass: "border-l-[1.5px] border-white/0",
  },
  layout: {
    label: "How the unit looks",
    description: "How the unit is shown to the questions after it",
    icon: LayoutTemplate,
    // A knot on the loop's line, like the loop's: in a light box
    color: "text-leaf",
    nameClass: "text-wood",
    knotClass: "rounded-[5px] border-[1.5px] border-twig bg-card",
  },
  session: {
    label: "Session",
    description: "URL parameters and display",
    // The Start row: a sprout where the main line begins
    icon: Sprout,
    color: "text-card",
    nameClass: "font-bold",
    knotClass: "rounded-full bg-leaf",
  },
  end: {
    label: "End here",
    description: "End the session here (screen out or complete)",
    icon: LogOut,
    color: "text-destructive",
    nameClass: "font-mono text-[13px] font-normal text-foreground/75",
  },
  stop: {
    label: "Stop unit if",
    description: "Stop a unit early when coders' answers say so (it then goes to no new coder)",
    icon: OctagonX,
    color: "text-destructive",
    nameClass: "font-normal text-foreground/75",
  },
};

/** How an item type is called, in a unit block (`inLoop`) or outside one. */
export function itemTypeText(type: ItemType, inLoop: boolean): { label: string; description: string } {
  const info = ITEM_TYPES[type];
  return (inLoop && info.inLoop) || info;
}

/** The answer types' icons (the type cards); in the tree a question is a leaf. */
export const ANSWER_TYPE_ICONS: Record<AnyVariableType["type"], LucideIcon> = {
  nominal: Tag,
  ordinal: ListOrdered,
  numeric: Hash,
  scale: Grid3x3,
  swipe: ArrowLeftRight,
  confirm: CircleCheck,
  text: TextCursorInput,
  experiment: Shuffle,
  span: Highlighter,
  relation: Spline,
  unspecified: CircleDashed,
};

/** A question's answer type in a word, next to it in the tree (not yet chosen: none, it says "to specify"). */
const ANSWER_TYPE_WORDS: Record<AnyVariableType["type"], string> = {
  nominal: "choice",
  ordinal: "ordered",
  numeric: "number",
  scale: "scale",
  swipe: "swipe",
  confirm: "confirm",
  text: "open",
  experiment: "random",
  span: "spans",
  relation: "relations",
  unspecified: "",
};

export function answerTypeWord(item: TreeNode): string {
  if (item.type !== "question") return "";
  const variable = item.variable;
  if (variable.type === "nominal" && variable.multiple) return "choices";
  return ANSWER_TYPE_WORDS[variable.type] ?? "";
}
