CREATE TABLE "partner_pref" (
	"provider_id" text NOT NULL,
	"user_id" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "partner_pref_provider_id_user_id_kind_pk" PRIMARY KEY("provider_id","user_id","kind")
);
--> statement-breakpoint
ALTER TABLE "partner_pref" ADD CONSTRAINT "partner_pref_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;