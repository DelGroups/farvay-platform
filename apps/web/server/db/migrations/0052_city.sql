ALTER TABLE "community_post" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "price_request" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "provider" ADD COLUMN "cities" text[] DEFAULT '{"baku"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "share_intent" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "tour_booking" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;--> statement-breakpoint
ALTER TABLE "trip" ADD COLUMN "city" text DEFAULT 'baku' NOT NULL;