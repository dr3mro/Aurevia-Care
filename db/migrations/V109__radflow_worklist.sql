-- Requirement IDs: RAD-01, ARC-02, OPS-02
-- Change: expand
--
-- Purpose: durable performing-site radiology worklist revisions and domain facts for RAD-01.
--   WorklistService previously kept orders and events only in process memory, so a restart or a
--   second replica lost or disagreed on clinical worklist state. These tables persist the
--   append-only order revisions and emitted facts.
-- Invariant: one revision per (organization_id, order_id, version); every revision and event is
--   tenant-owned and immutable after insert. The (organization_id, order_id, version=1) row makes
--   a duplicate receive impossible across restarts and replicas. Tenant and performing-site scope
--   are carried on every row so reads can be filtered without leaking another site's data.
-- RLS: ENABLE + FORCE ROW LEVEL SECURITY and a tenant_isolation policy are declared here because
--   V2's static table list does not cover tables introduced by later migrations.
-- Lock/volume: two new tables and indexes only; no backfill and no lock on existing tables.
-- Recovery / forward-fix: additive on a fresh database; no existing data is rewritten. Removing
--   the feature requires a forward migration that retires the routes before dropping tables.

CREATE TABLE public.radflow_worklist_order_revision (
    organization_id      uuid NOT NULL REFERENCES public.organization(organization_id),
    order_id             text NOT NULL CHECK (length(btrim(order_id)) > 0),
    version              integer NOT NULL CHECK (version >= 1),
    performing_site_id   text NOT NULL CHECK (length(btrim(performing_site_id)) > 0),
    patient_id           text NOT NULL CHECK (length(btrim(patient_id)) > 0),
    order_code           text NOT NULL CHECK (length(btrim(order_code)) > 0),
    urgency              text NOT NULL,
    clinical_question    text NOT NULL CHECK (length(btrim(clinical_question)) > 0),
    referrer             text NOT NULL CHECK (length(btrim(referrer)) > 0),
    status               text NOT NULL CHECK (status IN ('RECEIVED', 'SCHEDULED', 'PERFORMED', 'REPORTED')),
    scheduled_at         timestamptz,
    modality             text,
    accession            text,
    accession_issuer     text,
    study_instance_uid   text,
    workstation_ref      text,
    verified_patient_id  text,
    verified_accession   text,
    performed_at         timestamptz,
    reported_at          timestamptz,
    recorded_at          timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, order_id, version)
);

CREATE INDEX radflow_worklist_order_site_idx
    ON public.radflow_worklist_order_revision (organization_id, performing_site_id, order_id, version DESC);

CREATE TABLE public.radflow_worklist_event (
    organization_id    uuid NOT NULL REFERENCES public.organization(organization_id),
    event_id           uuid NOT NULL DEFAULT gen_random_uuid(),
    event_type         text NOT NULL,
    order_id           text NOT NULL CHECK (length(btrim(order_id)) > 0),
    order_version      integer NOT NULL CHECK (order_version >= 1),
    patient_id         text NOT NULL CHECK (length(btrim(patient_id)) > 0),
    performing_site_id text NOT NULL CHECK (length(btrim(performing_site_id)) > 0),
    accession          text,
    actor              text NOT NULL CHECK (length(btrim(actor)) > 0),
    destination        text,
    occurred_at        timestamptz NOT NULL,
    PRIMARY KEY (organization_id, event_id)
);

CREATE INDEX radflow_worklist_event_org_idx
    ON public.radflow_worklist_event (organization_id, occurred_at, event_id);
CREATE INDEX radflow_worklist_event_site_idx
    ON public.radflow_worklist_event (organization_id, performing_site_id, occurred_at, event_id);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['radflow_worklist_order_revision', 'radflow_worklist_event']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format($p$CREATE POLICY tenant_isolation ON public.%I
             USING (organization_id = public.app_org())
             WITH CHECK (organization_id = public.app_org())$p$, t);
        EXECUTE format($d$CREATE TRIGGER %I_no_update_delete
            BEFORE UPDATE OR DELETE ON public.%I
            FOR EACH ROW EXECUTE FUNCTION public.reject_immutable_mutation()$d$, t, t);
        EXECUTE format($d$CREATE TRIGGER %I_no_truncate
            BEFORE TRUNCATE ON public.%I
            FOR EACH STATEMENT EXECUTE FUNCTION public.reject_immutable_mutation()$d$, t, t);
    END LOOP;
END $$;

GRANT SELECT, INSERT ON public.radflow_worklist_order_revision TO aurevia_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.radflow_worklist_order_revision FROM aurevia_app;
GRANT SELECT, INSERT ON public.radflow_worklist_event TO aurevia_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.radflow_worklist_event FROM aurevia_app;
