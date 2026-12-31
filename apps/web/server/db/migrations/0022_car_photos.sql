CREATE TABLE "car_photo" (
	"id" text PRIMARY KEY NOT NULL,
	"car_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"shot" integer NOT NULL,
	"file_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"by" text NOT NULL,
	"verdict" text,
	"note" text,
	"verdict_by" text,
	"verdict_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stored_file" (
	"key" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"size" integer NOT NULL,
	"bytes" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "car_photo" ADD CONSTRAINT "car_photo_car_id_partner_car_id_fk" FOREIGN KEY ("car_id") REFERENCES "public"."partner_car"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car_photo" ADD CONSTRAINT "car_photo_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "car_photo_car" ON "car_photo" USING btree ("car_id","shot");