ALTER TABLE "partner_member" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "partner_member" ADD COLUMN "removed_at" timestamp with time zone;