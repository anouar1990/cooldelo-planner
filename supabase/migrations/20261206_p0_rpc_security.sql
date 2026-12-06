-- P0 Security Remediation: Phase 1 — Harden AI Wallet & Admin RPCs
-- Reversible via 20261206_p0_rpc_security_rollback.sql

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
        user_id,
        amount,
        balance_after,
        type,
        description,
        reference_id
    ) VALUES (
        p_user_id,
        p_credits,
        v_new_balance,
        'recharge',
        COALESCE(p_description, 'AI Credit Recharge'),
        p_reference_id
    );

    RETURN jsonb_build_object(
        'success', true,
        'balance', v_new_balance,
        'added', p_credits
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_or_create_ai_wallet(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_wallet RECORD;
BEGIN
    IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
       AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
        IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
            RAISE EXCEPTION 'Unauthorized: cannot access another user wallet.';
        END IF;
    END IF;

    SELECT * INTO v_wallet FROM public.ai_wallets WHERE user_id = p_user_id;
    IF NOT FOUND THEN
        INSERT INTO public.ai_wallets (user_id, balance, lifetime_purchased, lifetime_used, updated_at)
        VALUES (p_user_id, 0, 0, 0, NOW())
        ON CONFLICT (user_id) DO NOTHING;

        SELECT * INTO v_wallet FROM public.ai_wallets WHERE user_id = p_user_id;
    END IF;

    RETURN jsonb_build_object(
        'user_id', v_wallet.user_id,
        'balance', v_wallet.balance,
        'lifetime_purchased', v_wallet.lifetime_purchased,
        'lifetime_used', v_wallet.lifetime_used,
        'updated_at', v_wallet.updated_at
    );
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
    SET
        balance = v_new_balance,
        lifetime_used = lifetime_used + p_credits,
        updated_at = NOW()
    WHERE user_id = p_user_id;

    INSERT INTO public.ai_credit_transactions (
        user_id,
        amount,
        balance_after,
        type,
        description,
        reference_id
    ) VALUES (
        p_user_id,
        -p_credits,
        v_new_balance,
        'generation_usage',
        COALESCE(p_description, 'AI Generation'),
        p_reference_id
    );

    RETURN jsonb_build_object(
        'success', true,
        'balance', v_new_balance,
        'deducted', p_credits
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_db_size()
RETURNS TABLE(db_size_bytes bigint, table_sizes jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  db_bytes bigint;
  t_sizes jsonb;
BEGIN
  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
     AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL) THEN
    IF auth.uid() IS NULL OR NOT COALESCE(
      lower(auth.jwt() ->> 'email') = ANY (ARRAY[
        'admin@cooldelo.com',
        'anouarkharbache@gmail.com',
        'anouar@cooldelo.com',
        'anouar.kharbache@gmail.com'
      ]),
      false
    ) THEN
      RAISE EXCEPTION 'Unauthorized: admin privileges required.';
    END IF;
  END IF;

  SELECT pg_database_size(current_database()) INTO db_bytes;

  SELECT jsonb_object_agg(table_name, pg_total_relation_size(quote_ident(table_name)))
  INTO t_sizes
  FROM information_schema.tables
  WHERE table_schema = 'public';

  RETURN QUERY SELECT db_bytes, t_sizes;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_download_count(target_design_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF COALESCE(auth.role(), '') IS DISTINCT FROM 'service_role'
     AND NOT (session_user IN ('postgres', 'supabase_admin') AND auth.role() IS NULL)
     AND auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required to increment download count.';
  END IF;

  UPDATE public.designs
  SET downloads_count = downloads_count + 1
  WHERE id = target_design_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.add_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_ai_credits(uuid, integer, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deduct_ai_credits(uuid, integer, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_or_create_ai_wallet(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_ai_wallet(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_db_size() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_db_size() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.increment_download_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_download_count(uuid) TO authenticated, service_role;
