import type { StudyPage } from "@annotinder/contracts";

/** The study's pages (contracts `STUDY_PAGE_IDS`, also where presence says one is). Preview is opened with the Preview Study button, not from the study's navigation. */
export type TabId = StudyPage;

/** Each page's name in the URL (`/research/studies/<id>/<slug>`). */
export const TAB_SLUGS: Record<TabId, string> = {
  Overview: "overview",
  Design: "design",
  Units: "units",
  Coders: "coders",
  Deploy: "deploy",
  Links: "links",
  Results: "results",
  Settings: "settings",
  Preview: "preview",
};
