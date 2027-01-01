ALTER TABLE "hotel_booking" ADD COLUMN "provider_id" text;--> statement-breakpoint
CREATE INDEX "hotel_booking_provider" ON "hotel_booking" USING btree ("provider_id");--> statement-breakpoint
-- Stays booked after the hotel's own company joined were sold by it (ADR 0050); earlier ones stay with no seller.
UPDATE "hotel_booking" b SET "provider_id" = p."id" FROM "provider" p WHERE p."service" = 'hotel' AND p."listing" = b."hotel_id" AND b."created_at" >= p."created_at";
