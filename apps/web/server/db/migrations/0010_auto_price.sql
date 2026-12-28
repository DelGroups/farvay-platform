CREATE TABLE "auto_price" (
	"provider_id" text PRIMARY KEY NOT NULL,
	"on" boolean DEFAULT false NOT NULL,
	"low_sedan_minor" integer NOT NULL,
	"low_suv_minor" integer NOT NULL,
	"low_van_minor" integer NOT NULL,
	"per_km_minor" integer NOT NULL,
	"hours" text NOT NULL,
	"cars" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "luggage_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "offer" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "auto_price" ADD CONSTRAINT "auto_price_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;