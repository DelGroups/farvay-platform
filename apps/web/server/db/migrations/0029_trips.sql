CREATE TABLE "trip" (
	"id" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"customer_id" text NOT NULL,
	"first_day" text NOT NULL,
	"adults" integer NOT NULL,
	"children" integer NOT NULL,
	"plan" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
ALTER TABLE "price_request" ADD COLUMN "trip_id" text;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD COLUMN "trip_id" text;--> statement-breakpoint
ALTER TABLE "trip" ADD CONSTRAINT "trip_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_request" ADD CONSTRAINT "price_request_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfer_request" ADD CONSTRAINT "transfer_request_trip_id_trip_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trip"("id") ON DELETE no action ON UPDATE no action;