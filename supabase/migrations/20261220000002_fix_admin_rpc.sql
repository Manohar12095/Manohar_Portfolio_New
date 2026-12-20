-- ============================================================================
-- Fix public.create_or_update_admin_user()
--
-- auth.users.confirmed_at is a generated column in current Supabase
-- (LEAST(email_confirmed_at, phone_confirmed_at)), so inserting/updating it
-- raises "cannot insert a non-DEFAULT value into column confirmed_at".
-- This version writes only writable columns, validates inputs and keeps the
-- superuser-only self-check + grants.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.create_or_update_admin_user(
  new_email text,
  new_password text,
  new_role text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'extensions'
AS $$
DECLARE
  v_user_id uuid;
  v_encrypted_pw text;
  v_existing_id uuid;
  v_email text := lower(trim(coalesce(new_email, '')));
  v_role text := lower(trim(coalesce(new_role, '')));
BEGIN
  IF NOT public.is_portfolio_superuser() THEN
    RAISE EXCEPTION 'Unauthorized: Only a Super User can create or update admin users.';
  END IF;

  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'A valid email address is required.';
  END IF;

  IF new_password IS NULL OR length(new_password) < 8 THEN
    RAISE EXCEPTION 'Password must be at least 8 characters long.';
  END IF;

  IF v_role NOT IN ('superuser', 'editor', 'viewer') THEN
    RAISE EXCEPTION 'Invalid role. Use superuser, editor or viewer.';
  END IF;

  v_encrypted_pw := crypt(new_password, gen_salt('bf', 10));

  SELECT id INTO v_existing_id FROM auth.users WHERE lower(email) = v_email;

  IF v_existing_id IS NOT NULL THEN
    UPDATE auth.users
       SET encrypted_password = v_encrypted_pw,
           email_confirmed_at = COALESCE(email_confirmed_at, now()),
           confirmation_token = '',
           recovery_token = '',
           updated_at = now()
     WHERE id = v_existing_id;
    v_user_id := v_existing_id;
  ELSE
    v_user_id := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, confirmation_token, recovery_token,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_user_id, 'authenticated', 'authenticated', v_email, v_encrypted_pw,
      now(), '', '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('email', v_email, 'email_verified', true),
      now(), now()
    );

    INSERT INTO auth.identities (
      id, provider_id, user_id, identity_data, provider,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), v_email, v_user_id,
      jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
      'email', now(), now(), now()
    );
  END IF;

  INSERT INTO public.admin_roles (user_id, email, role, updated_at)
  VALUES (v_user_id, v_email, v_role, now())
  ON CONFLICT (email) DO UPDATE
    SET role = EXCLUDED.role,
        user_id = EXCLUDED.user_id,
        updated_at = now();

  RETURN json_build_object('success', true, 'user_id', v_user_id, 'email', v_email, 'role', v_role);
END;
$$;

REVOKE ALL ON FUNCTION public.create_or_update_admin_user(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_or_update_admin_user(text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_or_update_admin_user(text, text, text) TO authenticated;

COMMIT;
