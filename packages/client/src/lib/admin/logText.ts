import type { AccountActivity, KeyUsageDay, StudyChange } from "@annotinder/contracts";

// What the server records, in plain words (docs/client.md §7): the user's
// recent account activity (Sessions and API keys), a key's activity per
// day, and the study's history (Overview). An event or action this client
// doesn't know (a newer server's) is shown by its name.

/** "1 unit", "3 units". */
const count = (n: number | undefined, one: string, many = `${one}s`) =>
  n === undefined ? many : `${n.toLocaleString()} ${n === 1 ? one : many}`;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An unknown name, readable: "something_new" -> "Something new". */
const named = (name: string) => capital(name.replace(/_/g, " "));

/** A study as an entry names it. */
const studyName = (study: string | null | undefined) => (study ? `study '${study}'` : "a deleted study");

/** What an AI policy setting lets AI do (contracts aiPolicy.ts), after "AI may …". */
const AI_SETTINGS: Record<string, string> = {
  design: "design and manage",
  deploy: "deploy and pause",
  results: "read answers",
  units: "read unit data",
};
const aiSetting = (level: unknown) => (typeof level === "string" && AI_SETTINGS[level]) || "act";

/** What an entry of the user's account activity says: "Logged in", "API key 'laptop R' made". */
export function activityText({ event, details }: AccountActivity): string {
  const key = details.key ? `API key '${details.key}'` : "An API key";
  const study = studyName(details.study);
  switch (event) {
    case "login":
      return details.stepUp ? "Logged in again to confirm it's you" : "Logged in";
    case "identity_linked":
      return `Login${details.provider ? ` at ${details.provider}` : ""} linked to your account`;
    case "session_ended_at_provider":
      return "Session ended at your login provider";
    case "session_ended_by_user":
      return details.count ? `${count(details.count, "other session")} ended` : "A session ended";
    case "api_key_created":
      return `${key} made`;
    case "api_key_changed":
      return `${key} changed`;
    case "api_key_revoked":
      return `${key} revoked`;
    case "key_scopes_changed":
      return `What API keys may do in ${study} changed`;
    case "ai_access_allowed":
      return `AI allowed to ${aiSetting(details.setting)} in ${study}`;
    case "ai_access_withdrawn":
      return `AI no longer allowed to ${aiSetting(details.setting)} in ${study}`;
    case "study_exported":
      return `${capital(study)} exported`;
    case "answers_reset":
      return `${count(details.count, "answer")} reset in ${study}`;
    case "study_deleted":
      return `${capital(study)} deleted`;
    case "study_users_changed":
      return `Who has access to ${study} changed`;
    case "pin_set":
      return "PIN set";
    case "pin_removed":
      return "PIN removed";
    case "pin_used":
      return "Confirmed it's you with your PIN";
    case "pin_failed":
      return "A wrong PIN was entered";
    default:
      return named(event);
  }
}

/** An entry in one line: "Logged in · Firefox on Linux · with second factor · 145.1.2.3". */
export function activityLine(entry: AccountActivity): string {
  const factor =
    entry.details.mfa === undefined ? null : entry.details.mfa ? "with second factor" : "without second factor";
  return [activityText(entry), entry.device, factor, entry.address].filter(Boolean).join(" · ");
}

/** What a change in the study's history did: "Uploaded 200 units", "Deployed version 3". */
export function changeText({ what, details }: StudyChange): string {
  const n = (key: string) => (typeof details[key] === "number" ? (details[key] as number) : undefined);
  const group = typeof details.group === "string" ? details.group : "a column";
  switch (what) {
    case "study_created":
      return "Created the study";
    case "study_imported":
      return "Imported the study from an export";
    case "settings_changed":
      return "Changed the study's settings";
    case "team_changed":
      return "Changed who has access";
    case "key_scopes_changed":
      return "Changed what API keys may do";
    case "ai_access_allowed":
      return `Allowed AI to ${aiSetting(details.setting)}`;
    case "ai_access_withdrawn":
      return `No longer allowed AI to ${aiSetting(details.setting)}`;
    case "design_version_created":
      return "Started a new design version";
    case "design_saved":
      return "Saved the design";
    case "design_version_deleted":
      return "Deleted a design version";
    case "units_uploaded":
      return `Uploaded ${count(n("units"), "unit")}${n("replaced") ? ` (${n("replaced")!.toLocaleString()} replaced)` : ""}`;
    case "unit_deleted":
      return "Deleted a unit";
    case "unit_fields_changed":
      return "Changed the unit fields";
    case "sets_changed":
      return `Changed the sets of ${group}`;
    case "sets_deleted":
      return `Removed the sets of ${group}`;
    case "distribution_changed":
      return "Changed which units coders get";
    case "coders_added":
      return `Added ${count(n("count"), "coder")}`;
    case "coder_changed":
      return "Changed a coder";
    case "coders_deleted":
      return `Deleted the data of ${count(n("count"), "coder")}`;
    case "deletion_postponed":
      return "Postponed a coder's deletion request";
    case "link_revoked":
      return "Revoked a link";
    case "link_reopened":
      return "Reopened a link";
    case "link_secret_changed":
      return "Gave a link a new address";
    case "recruiter_page_made":
      return "Made the recruiter page";
    case "recruiter_page_renewed":
      return "Gave the recruiter page a new address";
    case "recruiter_page_off":
      return "Turned the recruiter page off";
    case "deployed":
      return n("version") ? `Deployed version ${n("version")}` : "Deployed";
    case "paused":
      return "Paused coding";
    case "resumed":
      return "Resumed coding";
    case "deployment_changed":
      return "Changed the deployment";
    case "answers_reset":
      return `Reset ${count(n("answers"), "answer")}`;
    case "changed":
      return "Made a change";
    default:
      return named(what);
  }
}

/** Who made a change, and how: "Jane Doe", "Jane Doe with API key 'laptop R'", "Jane Doe via Claude". */
export function changeBy({ by, via, keyName }: StudyChange): string {
  const who = by ?? "Someone";
  if (via === "key") return `${who} with ${keyName ? `API key '${keyName}'` : "an API key"}`;
  if (via === "mcp") return `${who} via ${keyName ?? "an AI assistant"}`;
  return who;
}

/** A key's activity in words: "Used on 5 of the last 7 days · 1,240 requests, 12 writes". */
export function keyUsageText(usage: readonly KeyUsageDay[]): string {
  const days = usage.filter((day) => day.requests > 0).length;
  if (days === 0) return `Not used in the last ${usage.length} days`;
  const requests = usage.reduce((sum, day) => sum + day.requests, 0);
  const writes = usage.reduce((sum, day) => sum + day.writes, 0);
  return `Used on ${days} of the last ${usage.length} days · ${count(requests, "request")}, ${count(writes, "write")}`;
}
