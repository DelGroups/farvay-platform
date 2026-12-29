-- Before one email may be on one team only: if an email is on two teams, the newer place is taken off (the oldest is the
-- one the panel already opened), so the index can be made.
UPDATE "partner_member" SET "removed_at" = now() WHERE "id" IN (SELECT "id" FROM (SELECT "id", row_number() OVER (PARTITION BY "email" ORDER BY "created_at") AS "n" FROM "partner_member" WHERE "removed_at" IS NULL) AS "d" WHERE "d"."n" > 1);--> statement-breakpoint
CREATE UNIQUE INDEX "partner_member_email_active" ON "partner_member" USING btree ("email") WHERE "partner_member"."removed_at" is null;