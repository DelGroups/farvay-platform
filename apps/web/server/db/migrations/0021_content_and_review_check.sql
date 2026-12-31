CREATE TABLE "knowledge_note" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"version" integer NOT NULL,
	"city" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "review" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "review" ADD COLUMN "hidden_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "knowledge_note_version" ON "knowledge_note" USING btree ("slug","version");--> statement-breakpoint
INSERT INTO "knowledge_note" ("id", "slug", "version", "city", "title", "body", "by") VALUES
  ('kn-baku-airport', 'baku.airport-to-city', 0, 'baku', 'Airport to the city', '', 'system'),
  ('kn-baku-old-city', 'baku.old-city', 0, 'baku', 'The Old City', '', 'system'),
  ('kn-baku-water', 'baku.tap-water', 0, 'baku', 'Tap water', '', 'system'),
  ('kn-baku-tipping', 'baku.tipping', 0, 'baku', 'Tipping', '', 'system')
ON CONFLICT DO NOTHING;
