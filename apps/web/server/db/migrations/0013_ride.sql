CREATE TABLE "ride" (
	"booking_id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"car_id" text NOT NULL,
	"driver_id" text NOT NULL,
	"step" text NOT NULL,
	"pin" text NOT NULL,
	"pin_tries" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ride" ADD CONSTRAINT "ride_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ride" ADD CONSTRAINT "ride_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ride" ADD CONSTRAINT "ride_car_id_partner_car_id_fk" FOREIGN KEY ("car_id") REFERENCES "public"."partner_car"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ride" ADD CONSTRAINT "ride_driver_id_partner_driver_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."partner_driver"("id") ON DELETE no action ON UPDATE no action;