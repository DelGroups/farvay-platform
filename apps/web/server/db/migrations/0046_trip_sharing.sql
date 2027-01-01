CREATE TABLE "share_ask" (
	"id" text PRIMARY KEY NOT NULL,
	"intent_id" text NOT NULL,
	"target_id" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "share_group" (
	"id" text PRIMARY KEY NOT NULL,
	"to_place" text NOT NULL,
	"from_place" text NOT NULL,
	"day" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_intent" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"what" text DEFAULT 'car' NOT NULL,
	"from_place" text NOT NULL,
	"to_place" text NOT NULL,
	"day" text NOT NULL,
	"flexible" boolean DEFAULT false NOT NULL,
	"people" integer NOT NULL,
	"bags" jsonb NOT NULL,
	"area" text NOT NULL,
	"leave_from" integer NOT NULL,
	"leave_to" integer NOT NULL,
	"language" text,
	"group_id" text,
	"status" text DEFAULT 'on' NOT NULL,
	"sample" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "share_message" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"author_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_vote" (
	"ask_id" text NOT NULL,
	"user_id" text NOT NULL,
	"yes" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_vote_ask_id_user_id_pk" PRIMARY KEY("ask_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "community_profile" ADD COLUMN "adult_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "share_ask" ADD CONSTRAINT "share_ask_intent_id_share_intent_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."share_intent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_ask" ADD CONSTRAINT "share_ask_target_id_share_intent_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."share_intent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_intent" ADD CONSTRAINT "share_intent_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_message" ADD CONSTRAINT "share_message_group_id_share_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."share_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_message" ADD CONSTRAINT "share_message_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_vote" ADD CONSTRAINT "share_vote_ask_id_share_ask_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."share_ask"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_vote" ADD CONSTRAINT "share_vote_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "share_ask_target" ON "share_ask" USING btree ("target_id");--> statement-breakpoint
CREATE INDEX "share_ask_intent" ON "share_ask" USING btree ("intent_id");--> statement-breakpoint
CREATE INDEX "share_intent_match" ON "share_intent" USING btree ("to_place","day","status");--> statement-breakpoint
CREATE INDEX "share_intent_user" ON "share_intent" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "share_message_group" ON "share_message" USING btree ("group_id","created_at");--> statement-breakpoint
-- Sample people said nothing was checked: they show the age answer, never "Identity checked".
UPDATE "community_profile" SET "adult_confirmed_at" = "id_checked_at", "id_checked_at" = NULL WHERE "sample" = true AND "id_checked_at" IS NOT NULL;
