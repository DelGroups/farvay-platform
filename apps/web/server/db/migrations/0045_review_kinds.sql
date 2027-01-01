ALTER TABLE "review" DROP CONSTRAINT "review_booking_id_booking_id_fk";
--> statement-breakpoint
ALTER TABLE "review" ADD COLUMN "kind" text DEFAULT 'ride' NOT NULL;
--> statement-breakpoint
ALTER TABLE "review" DROP CONSTRAINT "review_pkey";
--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_kind_booking_id_pk" PRIMARY KEY("kind","booking_id");
