import { Globe, Users, type LucideIcon } from "lucide-react";
import type { CoderKind, Invite } from "@annotinder/contracts";

/** The two kinds of coders a study can have, as the cards and the Who codes form name them. */
export const WHO_CODES: Record<CoderKind, { icon: LucideIcon; title: string; short: string; long: string }> = {
  expert: {
    icon: Users,
    title: "Expert coders",
    short: "Coders you know, each with their own units",
    long: "Best for content analysis with trained coders. Each coder has their own session, can come back to their units, and you can add units and redistribute them at any time.",
  },
  crowd: {
    icon: Globe,
    title: "Crowd (one link)",
    short: "One link for anyone: a survey, an experiment, or a crowd",
    long: "Best for many one-time coders: annotation at scale, or an experiment. Everyone starts from a single link, which a panel company can hand out, for example.",
  },
};

/** Who codes in a few words (the design tree's Start row); null: not chosen yet (that comes after the design). */
export function inviteSummary(invite: Invite | null): string | null {
  if (invite === null) return null;
  if (invite.mode === "coders") return "expert coders, signing in";
  const parts = ["crowd, one link"];
  if (invite.participantParam) parts.push(`participant id from ?${invite.participantParam.param}`);
  return parts.join(", ");
}
