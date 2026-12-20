-- ============================================================================
-- Disable public (self-service) signups at the database level.
--
-- GoTrue (Supabase Auth API) connects as `supabase_auth_admin`. Blocking
-- INSERTs on auth.users from that session role stops every public signup
-- endpoint (/auth/v1/signup, OAuth, invite) even if "Allow new users to sign
-- up" is left on in the dashboard.
--
-- Admin accounts are still created by the superuser-only RPC
-- `public.create_or_update_admin_user`, which runs over PostgREST
-- (session_user = authenticator) and is self-checked by is_portfolio_superuser().
-- Direct postgres maintenance connections are unaffected.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.block_public_signups()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog'
AS $$
BEGIN
  IF session_user = 'supabase_auth_admin' THEN
    RAISE EXCEPTION 'Public signups are disabled for this site.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.block_public_signups() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS tr_block_public_signups ON auth.users;

CREATE TRIGGER tr_block_public_signups
  BEFORE INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.block_public_signups();

COMMIT;
