ALTER TABLE "hotel_booking" ADD COLUMN "car" text;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD COLUMN "car_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD COLUMN "flight" text;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD COLUMN "luggage" jsonb;--> statement-breakpoint
ALTER TABLE "hotel_booking" ADD COLUMN "ride_booking_id" text;