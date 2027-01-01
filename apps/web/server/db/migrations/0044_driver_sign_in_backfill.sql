-- ADR 0042: driver sign-ins invited before linking existed get their driver row, with the same rule as an invite:
-- the company's one unlinked driver row of the same name, else a new row (two or more with that name: a new row too).
DO $$
DECLARE r record; d text; k int;
BEGIN
  FOR r IN
    SELECT m.id, m.provider_id, m.name FROM partner_member m
    WHERE m.role = 'driver' AND m.removed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM partner_driver x WHERE x.member_id = m.id AND x.status = 'active')
    ORDER BY m.created_at
  LOOP
    SELECT count(*), min(x.id) INTO k, d FROM partner_driver x
    WHERE x.provider_id = r.provider_id AND x.status = 'active' AND x.member_id IS NULL AND lower(x.name) = lower(coalesce(r.name, ''));
    IF k = 1 THEN
      UPDATE partner_driver SET member_id = r.id WHERE id = d;
      INSERT INTO event (id, entity, entity_id, type, actor, data)
      VALUES (gen_random_uuid()::text, 'partner_driver', d, 'partner_driver.linked', 'system', jsonb_build_object('memberId', r.id, 'by', 'backfill'));
    ELSE
      d := gen_random_uuid()::text;
      INSERT INTO partner_driver (id, provider_id, name, member_id, added_by)
      VALUES (d, r.provider_id, coalesce(nullif(r.name, ''), 'Driver'), r.id, 'system');
      INSERT INTO event (id, entity, entity_id, type, actor, data)
      VALUES (gen_random_uuid()::text, 'partner_driver', d, 'driver.added', 'system', jsonb_build_object('memberId', r.id, 'by', 'backfill'));
    END IF;
  END LOOP;
END $$;
