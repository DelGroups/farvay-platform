CREATE TABLE "hotel_booking" (
	"id" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"customer_id" text NOT NULL,
	"hotel_id" text NOT NULL,
	"room_id" text NOT NULL,
	"rate" text NOT NULL,
	"price_offer_id" text,
	"check_in" text NOT NULL,
	"check_out" text NOT NULL,
	"adults" integer NOT NULL,
	"child_ages" jsonb NOT NULL,
	"rooms" integer NOT NULL,
	"breakfast" boolean NOT NULL,
	"total_minor" integer NOT NULL,
	"first_night_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"pay_at_hotel" boolean NOT NULL,
	"free_cancel_until" text,
	"guest_name" text NOT NULL,
	"guest_phone" text,
	"guest_email" text,
	"status" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_booking_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "hotel_payment" (
	"id" text PRIMARY KEY NOT NULL,
	"booking_id" text NOT NULL,
	"kind" text NOT NULL,
	"gateway" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"refunded_minor" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_payment_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "price_offer" (
	"id" text PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"hotel_id" text NOT NULL,
	"room_id" text NOT NULL,
	"rate" text NOT NULL,
	"was_minor" integer NOT NULL,
	"total_minor" integer,
	"answer_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_request" (
	"id" text PRIMARY KEY NOT NULL,
	"customer_id" text NOT NULL,
	"check_in" text NOT NULL,
	"check_out" text NOT NULL,
	"adults" integer NOT NULL,
	"child_ages" jsonb NOT NULL,
	"rooms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_anonymous" boolean DEFAULT false;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD CONSTRAINT "hotel_booking_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hotel_payment" ADD CONSTRAINT "hotel_payment_booking_id_hotel_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."hotel_booking"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_offer" ADD CONSTRAINT "price_offer_request_id_price_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."price_request"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_request" ADD CONSTRAINT "price_request_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hotel_booking_customer" ON "hotel_booking" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "price_offer_request" ON "price_offer" USING btree ("request_id");