CREATE TABLE "share_seat" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"intent_id" text NOT NULL,
	"user_id" text NOT NULL,
	"offer_id" text NOT NULL,
	"seats" integer NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text DEFAULT 'AZN' NOT NULL,
	"status" text DEFAULT 'due' NOT NULL,
	"held_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "offer_id" text;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "picked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "pay_by" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_group" ADD COLUMN "booking_id" text;--> statement-breakpoint
ALTER TABLE "share_seat" ADD CONSTRAINT "share_seat_group_id_share_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."share_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_seat" ADD CONSTRAINT "share_seat_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_seat_group" ON "share_seat" USING btree ("group_id");