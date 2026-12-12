import { z } from "zod";
import { listResponse } from "../paging.js";
import { AccountDeletionSchema, ConfirmDeletionSchema } from "../account.js";
import {
  AdminListQuerySchema,
  AdminStudySchema,
  AdminStudyUpdateSchema,
  AdminLogEntrySchema,
  AdminUserCreateSchema,
  AdminUserSchema,
  AdminUserUpdateSchema,
  DomainRuleSchema,
  DomainRuleWriteSchema,
  PlanSchema,
  PlanWriteSchema,
  ResearcherRequestDecisionSchema,
  ResearcherRequestSchema,
  ServerSettingsSchema,
  ServerWarningSchema,
} from "../admin.js";

/**
 * The admin API (admin.ts, docs/api/admin.md): account role `admin`, with
 * the researcher API's authentication. Every change is logged (`listAdminLog`).
 */
export const adminEndpoints = {
  /** What makes this server less secure (docs/security.md "Hardening warnings"). */
  getWarnings: { method: "GET", path: "/admin/warnings", request: z.void(), response: z.array(ServerWarningSchema) },
  getSettings: { method: "GET", path: "/admin/settings", request: z.void(), response: ServerSettingsSchema },
  putSettings: {
    method: "PUT",
    path: "/admin/settings",
    request: ServerSettingsSchema,
    response: ServerSettingsSchema,
  },

  listPlans: { method: "GET", path: "/admin/plans", request: z.void(), response: z.array(PlanSchema) },
  createPlan: { method: "POST", path: "/admin/plans", request: PlanWriteSchema, response: PlanSchema },
  updatePlan: { method: "PUT", path: "/admin/plans/:id", request: PlanWriteSchema, response: PlanSchema },
  deletePlan: { method: "DELETE", path: "/admin/plans/:id", request: z.void(), response: z.void() },

  listDomains: { method: "GET", path: "/admin/domains", request: z.void(), response: z.array(DomainRuleSchema) },
  putDomain: {
    method: "PUT",
    path: "/admin/domains/:domain",
    request: DomainRuleWriteSchema,
    response: DomainRuleSchema,
  },
  deleteDomain: { method: "DELETE", path: "/admin/domains/:domain", request: z.void(), response: z.void() },

  /** Most recent logins first, 200 a page; `q` finds users by email address or name. */
  listUsers: {
    method: "GET",
    path: "/admin/users",
    request: z.void(),
    query: AdminListQuerySchema,
    response: listResponse("users", AdminUserSchema),
  },
  /** Invites by email (or changes the role of a user with that email). With role `admin`: sensitive. */
  createUser: { method: "POST", path: "/admin/users", request: AdminUserCreateSchema, response: AdminUserSchema },
  /** An invitation not claimed yet (a shadow user): withdrawn. A registered user: `deleteUser`. */
  deleteInvitation: { method: "DELETE", path: "/admin/users/:id", request: z.void(), response: z.void() },
  /** What deleting a user's account would delete, and what keeps it from being deleted. */
  getUserDeletion: {
    method: "GET",
    path: "/admin/users/:id/deletion",
    request: z.void(),
    response: AccountDeletionSchema,
  },
  /**
   * Deletes a registered user's account (the same route as `deleteInvitation`),
   * as the researcher API's `deleteAccount` does for one's own: sensitive, and
   * `confirm` is the user's email address. Not one's own account.
   */
  deleteUser: { method: "DELETE", path: "/admin/users/:id", request: ConfirmDeletionSchema, response: z.void() },
  /** Giving or taking the admin role is sensitive: a web session with a recent login or the PIN, never an API key (admin access itself needs a login with a second factor). */
  updateUser: { method: "PUT", path: "/admin/users/:id", request: AdminUserUpdateSchema, response: AdminUserSchema },

  /** The open requests, oldest first: at most 200. */
  listResearcherRequests: {
    method: "GET",
    path: "/admin/requests",
    request: z.void(),
    response: z.array(ResearcherRequestSchema),
  },
  decideResearcherRequest: {
    method: "POST",
    path: "/admin/requests/:userId",
    request: ResearcherRequestDecisionSchema,
    response: z.void(),
  },

  /** Newest first, 200 a page; `q` finds studies by name, owner's email address, or id (a number). */
  listAdminStudies: {
    method: "GET",
    path: "/admin/studies",
    request: z.void(),
    query: AdminListQuerySchema,
    response: listResponse("studies", AdminStudySchema),
  },
  updateAdminStudy: {
    method: "PUT",
    path: "/admin/studies/:id",
    request: AdminStudyUpdateSchema,
    response: AdminStudySchema,
  },

  /** Newest first, 100 a page; `q` finds entries by admin, action or target. */
  listAdminLog: {
    method: "GET",
    path: "/admin/log",
    request: z.void(),
    query: AdminListQuerySchema,
    response: listResponse("entries", AdminLogEntrySchema),
  },
} as const;
