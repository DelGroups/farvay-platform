CREATE TABLE "sign_in_try" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sign_in_try_email_at" ON "sign_in_try" USING btree ("email","kind","created_at");