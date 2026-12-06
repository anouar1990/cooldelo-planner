-- ============================================================================
-- Non-Destructive Rollback for 20261206_ai_credit_idempotency_gate1.sql
-- Preserves all wallet balances, credit transactions, and generation logs.
-- Only execute if Gate 2 has NOT been deployed (or after rolling back Gate 2).
-- ============================================================================

DROP FUNCTION IF EXISTS public.refund_ai_credits(uuid, text, text, text, bigint, uuid, text);
DROP FUNCTION IF EXISTS public.claim_stale_ai_generations(text, integer, integer, timestamptz, text);
DROP FUNCTION IF EXISTS public.complete_ai_generation(uuid, text, uuid, text, text, text);
DROP FUNCTION IF EXISTS public.renew_ai_generation_lease(uuid, text, uuid, integer);
DROP FUNCTION IF EXISTS public.mark_ai_generation_failure(uuid, text, uuid, text, text, integer, text);
DROP FUNCTION IF EXISTS public.start_ai_generation(uuid, integer, text, text, text, integer);

CREATE OR REPLACE FUNCTION public.add_ai_credits(
    p_user_id uuid,
    p_credits integer,
    p_reference_id text DEFAULT NULL::text,
    p_description text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_new_balance INTEGER;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        RAISE EXCEPTION 'Unauthorized: service_role required to add AI credits.';
    END IF;

    IF p_credits <= 0 THEN
        RAISE EXCEPTION 'Credits to add must be positive.';
    END IF;

    INSERT INTO public.ai_wallets (user_id, balance, lifetime_purchased, lifetime_used, updated_at)
    VALUES (p_user_id, p_credits, p_credits, 0, NOW())
    ON CONFLICT (user_id) DO UPDATE SET
        balance = public.ai_wallets.balance + p_credits,
        lifetime_purchased = public.ai_wallets.lifetime_purchased + p_credits,
        updated_at = NOW()
    RETURNING balance INTO v_new_balance;

    INSERT INTO public.ai_credit_transactions (
        user_id, amount, balance_after, type, description, reference_id
    ) VALUES (
        p_user_id, p_credits, v_new_balance, 'recharge', COALESCE(p_description, 'AI Credit Recharge'), p_reference_id
    );

    RETURN jsonb_build_object('success', true, 'balance', v_new_balance, 'added', p_credits);
END;
$function$;

CREATE OR REPLACE FUNCTION public.deduct_ai_credits(
    p_user_id uuid,
    p_credits integer,
    p_reference_id text DEFAULT NULL::text,
    p_description text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_current_balance INTEGER;
    v_new_balance INTEGER;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
            RAISE EXCEPTION 'Unauthorized: cannot deduct credits for another user.';
        END IF;
    END IF;

    IF p_credits <= 0 THEN
        RAISE EXCEPTION 'Credits to deduct must be positive.';
    END IF;

    PERFORM public.get_or_create_ai_wallet(p_user_id);

    SELECT balance INTO v_current_balance
    FROM public.ai_wallets
    WHERE user_id = p_user_id
    FOR UPDATE;

    IF v_current_balance < p_credits THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Insufficient AI credits',
            'code', 'INSUFFICIENT_CREDITS',
            'balance', v_current_balance,
            'required', p_credits
        );
    END IF;

    v_new_balance := v_current_balance - p_credits;

    UPDATE public.ai_wallets
    SET balance = v_new_balance, lifetime_used = lifetime_used + p_credits, updated_at = NOW()
    WHERE user_id = p_user_id;

    INSERT INTO public.ai_credit_transactions (
        user_id, amount, balance_after, type, description, reference_id
    ) VALUES (
        p_user_id, -p_credits, v_new_balance, 'generation_usage', COALESCE(p_description, 'AI Generation'), p_reference_id
    );

    RETURN jsonb_build_object('success', true, 'balance', v_new_balance, 'deducted', p_credits);
END;
$function$;

REVOKE ALL ON FUNCTION public.add_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_ai_credits(uuid, integer, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) TO authenticated, service_role;
