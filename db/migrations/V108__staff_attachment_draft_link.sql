-- Requirement IDs: MSG-03, MSG-07, ARC-02
-- Change: expand
-- Pending staff attachments are bound to a draft, not to a published message:
-- in instant mode the draft binding is the conversation id, in mail mode the
-- mail-draft id (V95). V91 stored that polymorphic draft id in message_id,
-- whose immediate NOT NULL foreign key to staff_message made a real-
-- PostgreSQL draft upload unpersistable (#1953). This migration adds the
-- nullable draft_id binding column, makes message_id nullable until
-- bindToMessage publishes it, and requires at least one binding on every row.
-- Legacy sent rows keep draft_id NULL and stay valid under the check.
--
-- staff_attachment_link already has ENABLE/FORCE row-level security, the
-- tenant_isolation policy and SELECT/INSERT/UPDATE grants for aurevia_app
-- from V91, so a new column needs no new policy or grant. draft_id carries no
-- foreign key: it references two different tables by mode, which no single
-- foreign key can express, and tenant isolation is enforced by RLS plus the
-- organization-scoped queries. Rollback is forward-fix only once pending
-- rows exist. Reserved version V108.

ALTER TABLE public.staff_attachment_link
    ALTER COLUMN message_id DROP NOT NULL;

ALTER TABLE public.staff_attachment_link
    ADD COLUMN draft_id uuid;

ALTER TABLE public.staff_attachment_link
    ADD CONSTRAINT staff_attachment_link_binding_chk
        CHECK (message_id IS NOT NULL OR draft_id IS NOT NULL);

CREATE INDEX staff_attachment_link_draft_idx
    ON public.staff_attachment_link (organization_id, draft_id, created_at, id);
