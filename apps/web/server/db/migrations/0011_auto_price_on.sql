-- Del 2026-12-29: automatic prices may be on for real transfer companies too (ADR 0012). Each company still turns its own
-- rules on; the luggage limit and the driver's luggage check after booking stay. Only a database still on the first
-- default moves; a value someone set by hand (off) is left alone.
UPDATE "setting" SET "value" = '"on"'::jsonb, "updated_at" = now() WHERE "key" = 'transfer.auto_price' AND "value" = '"sample_only"'::jsonb;
