CREATE TABLE "driver_position" (
	"driver_id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" integer NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "driver_position" ADD CONSTRAINT "driver_position_driver_id_partner_driver_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."partner_driver"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_position" ADD CONSTRAINT "driver_position_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;