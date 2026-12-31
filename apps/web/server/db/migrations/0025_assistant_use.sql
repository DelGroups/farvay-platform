CREATE TABLE "assistant_use" (
	"day" text NOT NULL,
	"who" text NOT NULL,
	"reads" integer DEFAULT 0 NOT NULL,
	"paid" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "assistant_use_day_who_pk" PRIMARY KEY("day","who")
);
