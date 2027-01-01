ALTER TABLE "ticket_item" ADD COLUMN "seller" text DEFAULT 'own' NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_item" ADD COLUMN "seller_hold" text;