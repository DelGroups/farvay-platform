ALTER TABLE "provider" ADD COLUMN "listing" text;--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_listing_unique" UNIQUE("listing");