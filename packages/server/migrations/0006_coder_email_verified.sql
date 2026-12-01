ALTER TABLE "coders" ADD COLUMN "email_verified_at" timestamp with time zone;--> statement-breakpoint
-- An expert coder's address is confirmed when they first signed in with it
-- where the study requires sign-in: the earliest session of theirs with
-- that address, in a study whose deployed design has coders sign in
UPDATE "coders" c SET "email_verified_at" = signed.first
FROM (
  SELECT cs."study_id", cs."coder", min(cs."created") AS first
  FROM "coder_sessions" cs
  JOIN "coders" k ON k."study_id" = cs."study_id" AND k."coder" = cs."coder"
  JOIN "deployments" d ON d."study_id" = cs."study_id"
  JOIN "design_versions" v ON v."id" = d."design_version_id"
  WHERE v."session"->'invite'->>'mode' = 'coders' AND v."session"->'invite'->>'link' = 'login'
    AND lower(cs."email") = lower(k."email")
  GROUP BY cs."study_id", cs."coder"
) signed
WHERE c."study_id" = signed."study_id" AND c."coder" = signed."coder" AND c."kind" = 'expert';
