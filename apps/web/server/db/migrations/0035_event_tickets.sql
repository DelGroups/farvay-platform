ALTER TABLE "ticket_item" ADD COLUMN "kind" text DEFAULT 'place' NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_item" ADD COLUMN "seat" text;--> statement-breakpoint
ALTER TABLE "ticket_item" ADD COLUMN "cancel_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ticket_item" ADD COLUMN "refund_pct" integer;