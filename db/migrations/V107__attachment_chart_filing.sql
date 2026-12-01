-- Requirement IDs: MSG-03, ARC-06, ARC-07
-- Change: expand
-- Canonical tenant-owned encounter-to-patient ownership and persisted chart
-- filing provenance. An encounter belongs to exactly one patient inside its
-- organization. Each chart filing stores the note and provenance of one filed
-- attachment. Forced row-level security confines every read and write to the
-- active tenant. A partial unique index makes a second FILED_TO_CHART fact for
-- the same attachment impossible even under concurrent retries.
--
-- Reserved version V107 for this schema.

CREATE TABLE public.encounter (
    organization_id uuid NOT NULL REFERENCES public.organization(organization_id),
    id              uuid NOT NULL,
    patient_id      uuid NOT NULL,
    PRIMARY KEY (organization_id, id),
    FOREIGN KEY (organization_id, patient_id)
        REFERENCES public.patient_record(organization_id, id)
);

CREATE TABLE public.attachment_chart_filing (
    organization_id uuid NOT NULL REFERENCES public.organization(organization_id),
    id              uuid NOT NULL,
    attachment_id   text NOT NULL,
    encounter_id    uuid NOT NULL,
    patient_id      uuid NOT NULL,
    note            text,
    checksum        text NOT NULL,
    file_name       text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
    actor_subject   text NOT NULL,
    filed_at        timestamptz NOT NULL,
    PRIMARY KEY (organization_id, id),
    UNIQUE (organization_id, attachment_id),
    FOREIGN KEY (organization_id, encounter_id)
        REFERENCES public.encounter(organization_id, id),
    FOREIGN KEY (organization_id, patient_id)
        REFERENCES public.patient_record(organization_id, id)
);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['encounter', 'attachment_chart_filing']
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format($p$CREATE POLICY tenant_isolation ON public.%I
             USING (organization_id = public.app_org())
             WITH CHECK (organization_id = public.app_org())$p$, t);
    END LOOP;
END $$;

-- The partial predicate matches the guarded append in JdbcAttachmentStore, so only
-- FILED_TO_CHART facts are deduplicated and access_denied facts remain repeatable.
CREATE UNIQUE INDEX attachment_event_filed_to_chart_uq
    ON public.attachment_event (organization_id, attachment_id, event_type)
    WHERE event_type = 'filed_to_chart';

CREATE INDEX encounter_patient_idx ON public.encounter (organization_id, patient_id);
CREATE INDEX attachment_chart_filing_encounter_idx
    ON public.attachment_chart_filing (organization_id, encounter_id);

REVOKE ALL ON public.encounter FROM PUBLIC;
REVOKE ALL ON public.attachment_chart_filing FROM PUBLIC;
GRANT SELECT, INSERT ON public.encounter TO aurevia_app;
GRANT SELECT, INSERT ON public.attachment_chart_filing TO aurevia_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.encounter FROM aurevia_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.attachment_chart_filing FROM aurevia_app;