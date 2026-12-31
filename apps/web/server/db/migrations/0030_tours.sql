CREATE TABLE "tour_booking" (
	"id" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"customer_id" text NOT NULL,
	"tour_id" text NOT NULL,
	"mode" text NOT NULL,
	"day" text NOT NULL,
	"start_at" text NOT NULL,
	"adults" integer NOT NULL,
	"children" integer NOT NULL,
	"car" text,
	"lang" text NOT NULL,
	"bags" jsonb NOT NULL,
	"place" text,
	"note" text,
	"guest_name" text NOT NULL,
	"guest_email" text,
	"status" text NOT NULL,
	"total_minor" integer,
	"currency" text DEFAULT 'AZN' NOT NULL,
	"answer_by" timestamp with time zone,
	"due_at" timestamp with time zone,
	"free_cancel_until" timestamp with time zone NOT NULL,
	"offer_id" text,
	"provider_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tour_booking_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "tour_offer" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"price_minor" integer NOT NULL,
	"detail" jsonb NOT NULL,
	"status" text NOT NULL,
	"valid_until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tour_payment" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"gateway" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"refunded_minor" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tour_payment_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "tour_booking" ADD CONSTRAINT "tour_booking_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_booking" ADD CONSTRAINT "tour_booking_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_offer" ADD CONSTRAINT "tour_offer_booking_id_tour_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."tour_booking"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_offer" ADD CONSTRAINT "tour_offer_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tour_payment" ADD CONSTRAINT "tour_payment_booking_id_tour_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."tour_booking"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tour_booking_customer" ON "tour_booking" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "tour_booking_day" ON "tour_booking" USING btree ("tour_id","day");--> statement-breakpoint
CREATE INDEX "tour_offer_booking" ON "tour_offer" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tour_offer_once" ON "tour_offer" USING btree ("booking_id","provider_id");