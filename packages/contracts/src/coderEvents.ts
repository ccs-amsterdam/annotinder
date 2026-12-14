import { z } from "zod";

/**
 * What changed in the coder's access: the researchers blocked or unblocked
 * them, paused or resumed the study, or changed its time to finish.
 */
export const ACCESS_CHANGES = ["blocked", "unblocked", "paused", "resumed", "time_limits"] as const;
export const AccessChangeSchema = z.enum(ACCESS_CHANGES);
export type AccessChange = z.infer<typeof AccessChangeSchema>;

/** `access`: the coder may (or may not) go on now. */
export const AccessEventSchema = z.object({ type: z.literal("access"), change: AccessChangeSchema });

/** `units`: the researchers gave the coder other units. */
export const UnitsEventSchema = z.object({ type: z.literal("units") });

/** `deployed`: a new version of the study was deployed. */
export const DeployedEventSchema = z.object({ type: z.literal("deployed") });

/**
 * An event of a coding session's stream (`GET /events`, docs/api/coder.md
 * "Live updates"), by its `type`. No answers or units: the client asks
 * again for what changed. Other types may come later; clients ignore
 * types they don't know.
 */
export const CoderEventSchema = z.discriminatedUnion("type", [
  AccessEventSchema,
  UnitsEventSchema,
  DeployedEventSchema,
]);
export type CoderEvent = z.infer<typeof CoderEventSchema>;
export type CoderEventType = CoderEvent["type"];
