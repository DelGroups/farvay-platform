CREATE TABLE "booking_message" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"from" text NOT NULL,
	"author_id" text NOT NULL,
	"text" text NOT NULL,
	"lang" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "partner_driver" ADD COLUMN "member_id" text;--> statement-breakpoint
ALTER TABLE "booking_message" ADD CONSTRAINT "booking_message_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_message_booking" ON "booking_message" USING btree ("booking_id","created_at");--> statement-breakpoint
ALTER TABLE "partner_driver" ADD CONSTRAINT "partner_driver_member_id_partner_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."partner_member"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_driver_member" ON "partner_driver" USING btree ("member_id") WHERE "partner_driver"."member_id" is not null and "partner_driver"."status" = 'active';