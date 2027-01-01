ALTER TABLE "partner_application" ADD COLUMN "refer_code" text;--> statement-breakpoint
ALTER TABLE "provider" ADD COLUMN "refer_code" text;--> statement-breakpoint
ALTER TABLE "provider" ADD COLUMN "referred_by" text;--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_refer_code_unique" UNIQUE("refer_code");