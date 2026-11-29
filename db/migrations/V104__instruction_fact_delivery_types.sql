-- Requirement IDs: ARC-01, ARC-02, OPS-02, MSG-05, ARC-07
-- Change: contract
-- Forward-fix: V104__instruction_fact_delivery_types.sql
-- Requires-expand: V64
--
-- OPS-06 declaration rationale: the statement-start DROP CONSTRAINT is classified
-- as destructive, so this file declares contract. No capability is actually
-- removed: the widened CHECK is re-added under the same name by the immediately
-- following statement in this same file and the same Flyway transaction. The
-- self-referential Forward-fix names that in-file restore, not a promise of a
-- later migration. Requires-expand names V64, which introduced the constraint
-- and is an expand migration.
--
-- Purpose: let public.instruction_fact record a tenant-scoped durable delivery
-- outcome as a typed fact, so a notification result is a database fact rather
-- than text parsed out of a note.
-- Invariant: the CHECK stays a strict allow-list. The five existing values are
-- unchanged and the two delivery values are appended. ENABLE/FORCE RLS, the
-- tenant_isolation policy, the two reject-mutation triggers and the V64 GRANTs
-- are deliberately not touched; instruction_fact_dispatch (V63) is another
-- table and is not involved.
-- Lock/volume: one ACCESS EXCLUSIVE lock on a small append-only table while a
-- validating ADD CONSTRAINT scans it. There is no rewrite and no backfill. The
-- value set only grows, so validation cannot reject an existing row, and the
-- lock keeps the brief drop/re-add interval invisible to other sessions.
-- Recovery/forward-fix: the two ALTERs are atomic with the surrounding Flyway
-- transaction; an interrupted apply rolls both back and Flyway re-applies V104.
-- A fresh database applies it directly and no later revert migration is needed.
-- Apply-time assertions: catalog invariants and accept/reject INSERT probes on a
-- synthetic tenant are checked below. Every probe row is rolled back inside a
-- PL/pgSQL subtransaction before this migration commits.

ALTER TABLE public.instruction_fact
    DROP CONSTRAINT instruction_fact_type_check;

ALTER TABLE public.instruction_fact
    ADD CONSTRAINT instruction_fact_type_check
    CHECK (type IN ('sent', 'replaced', 'superseded', 'withdrawn',
                    'dispatched', 'delivered', 'delivery_failed'));

-- The runtime harness that exercises these invariants lives in db/check.sh,
-- which is outside this task's scope. These apply-time assertions are the
-- in-scope durable proof: they run every time the migration is applied.
DO $v104_facts$
DECLARE
    v_org      constant uuid := '44444444-4444-4444-4444-444444444444';
    v_prev_org text := current_setting('app.current_org', true);
    v_type     text;
    v_id       uuid;
    v_seen     integer;
    v_accepted boolean;
BEGIN
    -- FORCE RLS applies to the migration owner too, so the tenant GUC must be
    -- set in this same session before the synthetic organization is inserted.
    PERFORM set_config('app.current_org', v_org::text, true);
    BEGIN
        IF public.app_org() IS DISTINCT FROM v_org THEN
            RAISE EXCEPTION 'V104 probe: tenant context is not active';
        END IF;
        IF EXISTS (SELECT 1 FROM public.organization WHERE organization_id = v_org) THEN
            RAISE EXCEPTION 'V104 probe: synthetic organization already present';
        END IF;
        INSERT INTO public.organization (organization_id, display_name)
            VALUES (v_org, 'V104 synthetic probe');

        -- New delivery outcomes must be accepted by the real named CHECK.
        FOREACH v_type IN ARRAY ARRAY['delivered', 'delivery_failed'] LOOP
            INSERT INTO public.instruction_fact
                (organization_id, thread_id, revision, type, occurred_at, note)
            VALUES (v_org, 'v104-probe-' || v_type, 1, v_type, now(),
                    'v104 apply-time probe')
            RETURNING id INTO v_id;
            SELECT count(*) INTO v_seen
              FROM public.instruction_fact
             WHERE organization_id = v_org AND id = v_id
               AND thread_id = 'v104-probe-' || v_type
               AND type = v_type AND note = 'v104 apply-time probe';
            IF v_seen <> 1 THEN
                RAISE EXCEPTION 'V104 probe: % visible % times, expected 1', v_type, v_seen;
            END IF;
        END LOOP;

        SELECT count(*) INTO v_seen
          FROM public.instruction_fact
         WHERE organization_id = v_org AND thread_id LIKE 'v104-probe-%';
        IF v_seen <> 2 THEN
            RAISE EXCEPTION 'V104 probe: expected 2 accepted rows, got %', v_seen;
        END IF;

        -- An unknown type must still be rejected by this exact named CHECK.
        -- A separate nested block keeps its 23514 from rolling back the two
        -- accepted probes above; the flag makes a wrong success fail the apply.
        v_accepted := false;
        BEGIN
            INSERT INTO public.instruction_fact
                (organization_id, thread_id, revision, type, occurred_at, note)
            VALUES (v_org, 'v104-probe-unknown', 1, 'delivery_exploded', now(),
                    'v104 apply-time probe');
            v_accepted := true;
        -- Catch broadly here and then require the exact 23514/check-constraint
        -- signature: a NOT NULL, FK or RLS error must not be mistaken for a
        -- successful rejection of the unknown type.
        EXCEPTION WHEN OTHERS THEN
            IF SQLSTATE <> '23514' THEN
                RAISE EXCEPTION 'V104 probe: unexpected SQLSTATE % for unknown type', SQLSTATE;
            END IF;
            IF SQLERRM NOT LIKE '%instruction_fact_type_check%' THEN
                RAISE EXCEPTION 'V104 probe: rejection from wrong constraint: %', SQLERRM;
            END IF;
        END;
        IF v_accepted THEN
            RAISE EXCEPTION 'V104 probe: unknown type was accepted by the CHECK';
        END IF;

        SELECT count(*) INTO v_seen
          FROM public.instruction_fact
         WHERE organization_id = v_org AND thread_id LIKE 'v104-probe-%';
        IF v_seen <> 2 THEN
            RAISE EXCEPTION 'V104 probe: unknown-type probe changed accepted rows to %', v_seen;
        END IF;

        -- A dedicated SQLSTATE cannot collide with a real check violation or
        -- with an ordinary P0001 assertion failure; catching it rolls back all
        -- probe DML while leaving the two ALTER statements intact.
        RAISE EXCEPTION 'V104 probe rollback sentinel' USING ERRCODE = 'ZV104';
    EXCEPTION WHEN SQLSTATE 'ZV104' THEN
        NULL;
    END;

    -- The context is still the synthetic tenant, so FORCE RLS cannot hide a
    -- surviving probe row and make the rollback assertion pass falsely.
    IF EXISTS (SELECT 1 FROM public.instruction_fact
                WHERE organization_id = v_org AND thread_id LIKE 'v104-probe-%') THEN
        RAISE EXCEPTION 'V104 probe: probe facts survived rollback';
    END IF;
    IF EXISTS (SELECT 1 FROM public.organization WHERE organization_id = v_org) THEN
        RAISE EXCEPTION 'V104 probe: synthetic organization survived rollback';
    END IF;
    PERFORM set_config('app.current_org', coalesce(v_prev_org, ''), true);
EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('app.current_org', coalesce(v_prev_org, ''), true);
    RAISE;
END $v104_facts$;

-- Catalog regression guards: the widened CHECK and every tenant-safety object
-- must still exist after the drop and re-add. This block is separate from the
-- sentinel handler so no real P0001 assertion failure can be swallowed there.
DO $v104_catalog$
DECLARE
    v_def     text;
    v_value   text;
    v_trigger text;
    v_count   integer;
BEGIN
    SELECT pg_get_constraintdef(c.oid) INTO v_def
      FROM pg_constraint c
     WHERE c.conrelid = 'public.instruction_fact'::regclass
       AND c.conname = 'instruction_fact_type_check'
       AND c.contype = 'c';
    IF v_def IS NULL THEN
        RAISE EXCEPTION 'V104 catalog: instruction_fact_type_check is missing';
    END IF;
    -- Substring match: PostgreSQL may render IN as ANY(ARRAY[...]::text[]).
    FOREACH v_value IN ARRAY ARRAY[
        'sent', 'replaced', 'superseded', 'withdrawn',
        'dispatched', 'delivered', 'delivery_failed'
    ] LOOP
        IF position(quote_literal(v_value) IN v_def) = 0 THEN
            RAISE EXCEPTION 'V104 catalog: % is not an allowed type', v_value;
        END IF;
    END LOOP;

    IF NOT EXISTS (
        SELECT 1 FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
         WHERE c.relname = 'instruction_fact' AND c.relkind = 'r'
           AND c.relrowsecurity AND c.relforcerowsecurity
    ) THEN
        RAISE EXCEPTION 'V104 catalog: instruction_fact lost ENABLE or FORCE RLS';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
         WHERE schemaname = 'public' AND tablename = 'instruction_fact'
           AND policyname = 'tenant_isolation'
    ) THEN
        RAISE EXCEPTION 'V104 catalog: tenant_isolation policy is missing';
    END IF;

    FOREACH v_trigger IN ARRAY ARRAY[
        'instruction_fact_no_update_delete', 'instruction_fact_no_truncate'
    ] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_trigger t
              JOIN pg_class c ON c.oid = t.tgrelid
              JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
             WHERE c.relname = 'instruction_fact'
               AND t.tgname = v_trigger
               AND NOT t.tgisinternal
               AND t.tgfoid = 'public.reject_immutable_mutation()'::regprocedure
        ) THEN
            RAISE EXCEPTION 'V104 catalog: trigger % is missing or changed', v_trigger;
        END IF;
    END LOOP;

    SELECT count(*) INTO v_count
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     WHERE c.relname = 'instruction_fact' AND NOT t.tgisinternal;
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'V104 catalog: expected 2 instruction_fact triggers, got %', v_count;
    END IF;

    IF NOT has_table_privilege('aurevia_app', 'public.instruction_fact', 'SELECT')
       OR NOT has_table_privilege('aurevia_app', 'public.instruction_fact', 'INSERT') THEN
        RAISE EXCEPTION 'V104 catalog: aurevia_app lost SELECT or INSERT on instruction_fact';
    END IF;
    IF has_table_privilege('aurevia_app', 'public.instruction_fact', 'UPDATE')
       OR has_table_privilege('aurevia_app', 'public.instruction_fact', 'DELETE')
       OR has_table_privilege('aurevia_app', 'public.instruction_fact', 'TRUNCATE') THEN
        RAISE EXCEPTION 'V104 catalog: aurevia_app gained a mutation privilege on instruction_fact';
    END IF;
END $v104_catalog$;
