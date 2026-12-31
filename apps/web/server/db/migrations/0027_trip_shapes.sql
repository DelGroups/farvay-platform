ALTER TABLE "transfer_request" ADD COLUMN "kind" text DEFAULT 'transfer' NOT NULL;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "hours" integer;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "outside_city" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "return_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "same_driver_back" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "stops" jsonb DEFAULT '[]'::jsonb NOT NULL;