-- Requirement IDs: IAM-01, ARC-02, OPS-02
-- Change: expand
--
-- Purpose: give operators one audited, server-owned command to suspend or resume
--   scheduled work for a single organization. Scheduled jobs read the explicit
--   organization.active flag through public.active_organization_ids() (V101); no
--   request path may change that flag, so this function is executable only by
--   the migration/operator role and no table grant is widened.
-- Invariant: public.set_organization_active(organization, active, reason) changes
--   exactly organization.active for that organization and appends exactly one
--   audit_event when the flag really changes; repeating the same flag appends
--   nothing. The target tenant is bound transaction-locally before the row lock,
--   the UPDATE and the audit INSERT, then restored, so FORCE RLS cannot hide the
--   row or attribute the event to another tenant.
-- RLS: organization, audit_event and user_identity keep ENABLE + FORCE ROW LEVEL
--   SECURITY and V2's tenant_isolation policy. No policy, table grant or
--   BYPASSRLS privilege is changed. V101's owner-only permissive policy lets the
--   definer lock the target row; the audit_event INSERT and V3/V98 trigger reads
--   rely on the transaction-local app.current_org binding because audit_event
--   has no permissive owner policy. Reuse of the V3 hash-chain trigger keeps the
--   ledger append-only for every role, including this function's owner.
-- Grants: EXECUTE is revoked from PUBLIC and granted only to aurevia_migrate.
--   The application role keeps SELECT-only on organization and cannot reach the
--   function, so no HTTP request can mutate the scheduling flag.
-- Lock/volume: CREATE FUNCTION takes a brief catalog lock; no row rewrite,
--   backfill or index build. Each call locks one organization row, writes one
--   UPDATE and at most one audit INSERT; the V3 trigger serializes per tenant.
-- Invocation (runbook, synthetic identifier): bind the operator subject before
--   the call so V98 can attribute the audit row from the target tenant's
--   user_identity; without it actor_id is NULL and the event is unattributed.
--   psql -h <host> -U aurevia_migrate -d aurevia -c "SET app.actor = '<operator-subject>';
--     SELECT public.set_organization_active('62222222-2222-2222-2222-222222222222',
--       false, 'suspend scheduled work for maintenance');"
-- Verification: as aurevia_app, SELECT organization_id FROM
--   public.active_organization_ids(); the suspended identifier must be absent.
--   With app.current_org bound to that tenant, SELECT ok, note FROM
--   public.audit_verify_chain('62222222-2222-2222-2222-222222222222') must show
--   ok = true for every chained row.
-- Recovery: invoke the command again with p_active = true and a fresh reason to
--   restore scheduling. REVOKE ALL ON FUNCTION ... FROM PUBLIC (already applied
--   here) removes inherited PUBLIC access; the owner has inherent EXECUTE, so a
--   complete disable requires a later contract migration that drops or renames
--   the function with Requires-expand: V105. No audit row is ever rewritten.

CREATE FUNCTION public.set_organization_active(
    p_organization_id uuid, p_active boolean, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
DECLARE
    v_prev_org text := current_setting('app.current_org', true);
    v_current  boolean;
BEGIN
    -- An operator action must name a target, a decision and an accountable
    -- reason before anything is written to the append-only audit chain.
    IF p_organization_id IS NULL OR p_active IS NULL
       OR p_reason IS NULL OR btrim(p_reason, E' \t\n\r') = '' THEN
        RAISE EXCEPTION 'set_organization_active: id, active and reason are required'
            USING ERRCODE = '22023';
    END IF;

    -- FORCE RLS also binds the definer. Bind the target for the row lock and for
    -- the audit_event/user_identity reads performed by V3's insert trigger.
    PERFORM set_config('app.current_org', p_organization_id::text, true);

    SELECT o.active INTO v_current
      FROM public.organization AS o
     WHERE o.organization_id = p_organization_id
       FOR UPDATE;
    IF NOT FOUND THEN
        -- The statement abort discards the transaction-local GUC; no write has
        -- happened and no audit row can describe a tenant that does not exist.
        RAISE EXCEPTION 'set_organization_active: organization % not found', p_organization_id
            USING ERRCODE = '22023';
    END IF;

    IF v_current IS DISTINCT FROM p_active THEN
        UPDATE public.organization AS o
           SET active = p_active
         WHERE o.organization_id = p_organization_id;
        -- actor_id is deliberately omitted: V3/V98 derives it from app.actor in
        -- the target tenant. p_reason carries the operator's accountable note.
        INSERT INTO public.audit_event
            (organization_id, action, resource_type, resource_id, outcome, purpose)
        VALUES (p_organization_id, 'organization_scheduling_toggled', 'organization',
                p_organization_id::text, 'success', p_reason);
    END IF;

    -- One restore covers both the change and no-op paths. A RAISE above aborts
    -- the statement, which reverts the transaction-local setting automatically;
    -- coalesce keeps a never-set GUC empty rather than writing a NULL setting.
    PERFORM set_config('app.current_org', coalesce(v_prev_org, ''), true);
END $fn$;

ALTER FUNCTION public.set_organization_active(uuid, boolean, text) OWNER TO aurevia_migrate;

REVOKE ALL ON FUNCTION public.set_organization_active(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_organization_active(uuid, boolean, text) TO aurevia_migrate;
