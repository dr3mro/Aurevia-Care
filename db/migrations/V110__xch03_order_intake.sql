-- Requirement IDs: XCH-03, XCH-01, ARC-01, ARC-02, ARC-03
-- Change: expand
-- Recipient-side response record intake (XCH-03): when an order is released
-- (POST /api/v1/orders), the sender creates the recipient organization's
-- response record in the same transaction, from the released snapshot only.
-- The response record is owned by the recipient (organization_id = destination).
-- The sender is allowed to insert only when a matching exchange_work_item proves
-- the sender released that exact order to that recipient in the active tenant.
-- No existing row or policy is removed.
--
-- The response record id is the same identifier as the released exchange_order.id
-- (the order_ref carried by the work item). This keeps the two records tied to
-- one released order without a second identifier.

CREATE POLICY exchange_response_order_sender_intake ON public.exchange_response_order FOR INSERT
    WITH CHECK (
        organization_id <> public.exchange_response_app_org()
        AND EXISTS (
            SELECT 1 FROM public.exchange_work_item w
             WHERE w.organization_id = public.exchange_response_app_org()
               AND w.destination_org = exchange_response_order.organization_id
               AND w.order_ref = exchange_response_order.id
        )
    );

CREATE POLICY exchange_response_revision_sender_intake ON public.exchange_response_revision FOR INSERT
    WITH CHECK (
        organization_id <> public.exchange_response_app_org()
        AND EXISTS (
            SELECT 1 FROM public.exchange_work_item w
             WHERE w.organization_id = public.exchange_response_app_org()
               AND w.destination_org = exchange_response_revision.organization_id
               AND w.order_ref = exchange_response_revision.order_id
        )
    );

CREATE POLICY exchange_response_event_sender_intake ON public.exchange_response_event FOR INSERT
    WITH CHECK (
        organization_id <> public.exchange_response_app_org()
        AND EXISTS (
            SELECT 1 FROM public.exchange_work_item w
             WHERE w.organization_id = public.exchange_response_app_org()
               AND w.destination_org = exchange_response_event.organization_id
               AND w.order_ref = exchange_response_event.order_id
        )
    );

-- Intake ledgers are written by the sender in the same transaction. The sender's
-- identity is resolved in the sender's active tenant; normal recipient-side
-- writes still resolve in the recipient tenant (the first branch).
CREATE OR REPLACE FUNCTION public.set_exchange_response_actor_from_actor()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog
AS $$
DECLARE v_actor uuid;
DECLARE v_subject text := NULLIF(current_setting('app.actor', true), '');
BEGIN
    SELECT id INTO v_actor FROM public.user_identity
     WHERE organization_id = NEW.organization_id
       AND subject = v_subject;
    IF v_actor IS NULL THEN
        SELECT id INTO v_actor FROM public.user_identity
         WHERE organization_id = public.exchange_response_app_org()
           AND subject = v_subject;
    END IF;
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'xch03 ledger entry requires an authenticated actor of the active tenant'
            USING ERRCODE = '42501';
    END IF;
    NEW.actor_id := v_actor;
    RETURN NEW;
END $$;
