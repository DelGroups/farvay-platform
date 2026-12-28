CREATE TABLE "ticket_item" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"place_id" text NOT NULL,
	"combo_id" text,
	"day" text NOT NULL,
	"slot" text,
	"quantities" jsonb NOT NULL,
	"people" integer NOT NULL,
	"price_minor" integer NOT NULL,
	"code" text,
	"free_cancel_until" text
);
--> statement-breakpoint
CREATE TABLE "ticket_order" (
	"id" text PRIMARY KEY NOT NULL,
	"ref" text NOT NULL,
	"customer_id" text NOT NULL,
	"total_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"guest_name" text NOT NULL,
	"guest_email" text,
	"guest_phone" text,
	"status" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_order_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "ticket_payment" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"gateway" text NOT NULL,
	"amount_minor" integer NOT NULL,
	"currency" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text NOT NULL,
	"refunded_minor" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_payment_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "ticket_item" ADD CONSTRAINT "ticket_item_order_id_ticket_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."ticket_order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_customer_id_user_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_payment" ADD CONSTRAINT "ticket_payment_order_id_ticket_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."ticket_order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_item_order" ON "ticket_item" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "ticket_item_slot" ON "ticket_item" USING btree ("place_id","day","slot");--> statement-breakpoint
CREATE INDEX "ticket_order_customer" ON "ticket_order" USING btree ("customer_id");