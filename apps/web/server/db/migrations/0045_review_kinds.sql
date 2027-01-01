ALTER TABLE "review" DROP CONSTRAINT "review_booking_id_booking_id_fk";
--> statement-breakpoint
ALTER TABLE "review" ADD COLUMN "kind" text DEFAULT 'ride' NOT NULL;