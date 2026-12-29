CREATE TABLE "partner_car" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"model" text NOT NULL,
	"plate" text NOT NULL,
	"year" integer NOT NULL,
	"car" text NOT NULL,
	"level" text NOT NULL,
	"seats" integer NOT NULL,
	"status" text DEFAULT 'checking' NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_driver" (
	"id" text PRIMARY KEY NOT NULL,
	"provider_id" text NOT NULL,
	"name" text NOT NULL,
	"about" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"added_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "partner_car" ADD CONSTRAINT "partner_car_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_driver" ADD CONSTRAINT "partner_driver_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_car_provider" ON "partner_car" USING btree ("provider_id");--> statement-breakpoint
CREATE INDEX "partner_driver_provider" ON "partner_driver" USING btree ("provider_id");