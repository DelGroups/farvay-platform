CREATE TABLE "way_offer" (
	"id" text PRIMARY KEY NOT NULL,
	"trip_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"total_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"shares" jsonb NOT NULL,
	"car_model" text NOT NULL,
	"car_year" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"sep" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "hotel_payment" ADD COLUMN "group_id" text;--> statement-breakpoint
ALTER TABLE "offer" ADD COLUMN "way_offer_id" text;--> statement-breakpoint
ALTER TABLE "payment" ADD COLUMN "group_id" text;--> statement-breakpoint
ALTER TABLE "way_offer" ADD CONSTRAINT "way_offer_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "way_offer" ADD CONSTRAINT "way_offer_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "way_offer_trip" ON "way_offer" USING btree ("trip_id");