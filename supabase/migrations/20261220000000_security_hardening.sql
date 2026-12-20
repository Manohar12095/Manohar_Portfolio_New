-- ============================================================================
-- Commercial security hardening (2026-12-20)
--
-- Fixes:
--   1. Removes leftover test accounts created during early development.
--   2. Stops self-signup auto-confirmation trigger; admin accounts are created
--      only by a verified superuser through create_or_update_admin_user().
--   3. Locks contact_messages / security_alerts / visitor_blocks / telemetry
--      reads & writes down to superusers where the admin UI requires it.
--   4. Moves public visitor telemetry reads & writes behind narrow
--      SECURITY DEFINER RPCs so the anon key can no longer dump or tamper
--      with every visitor row.
--   5. Restricts portfolio-media storage writes to portfolio editors/superusers.
--   6. Revokes PUBLIC/anon EXECUTE on the admin-user creation RPC.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Remove leftover test accounts
-- ----------------------------------------------------------------------------
DELETE FROM auth.identities
 WHERE user_id IN (
   SELECT id FROM auth.users
    WHERE lower(email) IN (
      'testuser@manohar.com',
      'newuser1@manohar.com',
      'invited_1795325799769@manohar.com',
      'flow_test_1795330079297@manohar.com',
      'instant_1795330192664@manohar.com',
      'temp@manohar.com',
      'temp@manohar.portfolio'
    )
 );

DELETE FROM auth.users
 WHERE lower(email) IN (
   'testuser@manohar.com',
   'newuser1@manohar.com',
   'invited_1795325799769@manohar.com',
   'flow_test_1795330079297@manohar.com',
   'instant_1795330192664@manohar.com',
   'temp@manohar.com',
   'temp@manohar.portfolio'
 );

-- ----------------------------------------------------------------------------
-- 2. Remove the auto-confirm signup backdoor
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS tr_auto_confirm_new_users ON auth.users;
DROP FUNCTION IF EXISTS public.auto_confirm_new_users();

-- ----------------------------------------------------------------------------
-- 3. contact_messages: public insert only; superuser reads/updates/deletes
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated owners can read contact messages" ON public.contact_messages;
DROP POLICY IF EXISTS "Anyone can insert contact messages" ON public.contact_messages;

CREATE POLICY "Anyone can insert contact messages"
  ON public.contact_messages FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(coalesce(name, '')) BETWEEN 1 AND 200
    AND char_length(coalesce(email, '')) BETWEEN 3 AND 320
    AND char_length(coalesce(message, '')) BETWEEN 1 AND 5000
  );

CREATE POLICY "Superuser can read contact messages"
  ON public.contact_messages FOR SELECT
  TO authenticated
  USING (public.is_portfolio_superuser());

CREATE POLICY "Superuser can update contact messages"
  ON public.contact_messages FOR UPDATE
  TO authenticated
  USING (public.is_portfolio_superuser())
  WITH CHECK (public.is_portfolio_superuser());

CREATE POLICY "Superuser can delete contact messages"
  ON public.contact_messages FOR DELETE
  TO authenticated
  USING (public.is_portfolio_superuser());

-- ----------------------------------------------------------------------------
-- 4. security_alerts: public insert only; superuser reads/manages
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can read security alerts" ON public.security_alerts;
DROP POLICY IF EXISTS "Authenticated owners can manage security alerts" ON public.security_alerts;

CREATE POLICY "Superuser can read security alerts"
  ON public.security_alerts FOR SELECT
  TO authenticated
  USING (public.is_portfolio_superuser());

CREATE POLICY "Superuser can update security alerts"
  ON public.security_alerts FOR UPDATE
  TO authenticated
  USING (public.is_portfolio_superuser())
  WITH CHECK (public.is_portfolio_superuser());

CREATE POLICY "Superuser can delete security alerts"
  ON public.security_alerts FOR DELETE
  TO authenticated
  USING (public.is_portfolio_superuser());

-- ----------------------------------------------------------------------------
-- 5. visitor_blocks: public can read active blocks only; superuser manages
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow admin full access to visitor blocks" ON public.visitor_blocks;
DROP POLICY IF EXISTS "Allow public read access to active blocks" ON public.visitor_blocks;

CREATE POLICY "Allow public read access to active blocks"
  ON public.visitor_blocks FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

CREATE POLICY "Superuser can manage visitor blocks"
  ON public.visitor_blocks FOR ALL
  TO authenticated
  USING (public.is_portfolio_superuser())
  WITH CHECK (public.is_portfolio_superuser());

-- ----------------------------------------------------------------------------
-- 6. visitor_telemetry: RPCs for visitors, superuser for everything else
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.write_visitor_telemetry(
  p_session_id text,
  p_payload jsonb,
  p_is_update boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_payload jsonb;
BEGIN
  IF p_session_id IS NULL OR length(p_session_id) < 6 OR length(p_session_id) > 128 THEN
    RAISE EXCEPTION 'Invalid session id';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Invalid telemetry payload';
  END IF;

  -- Blocking/moderation columns are owned by superusers and can never be
  -- changed through the public telemetry writer.
  v_payload := p_payload - 'id' - 'session_id' - 'is_blocked' - 'blocked_until' - 'block_reason';

  IF p_is_update THEN
    UPDATE public.visitor_telemetry t
       SET (visitor_name, device_type, os, browser, screen_resolution, viewport_size,
            pixel_ratio, language, timezone, network_type, downlink_speed, cpu_cores,
            device_memory, referrer, login_time, last_active_at, duration_seconds,
            pages_viewed, actions, security_alerts, threat_level, device_id,
            login_count, login_history)
         = (SELECT r.visitor_name, r.device_type, r.os, r.browser,
                   r.screen_resolution, r.viewport_size, r.pixel_ratio, r.language,
                   r.timezone, r.network_type, r.downlink_speed, r.cpu_cores,
                   r.device_memory, r.referrer, r.login_time, r.last_active_at,
                   r.duration_seconds, r.pages_viewed, r.actions, r.security_alerts,
                   r.threat_level, r.device_id, r.login_count, r.login_history
              FROM jsonb_populate_record(t, v_payload) r)
     WHERE t.session_id = p_session_id;
    RETURN;
  END IF;

  INSERT INTO public.visitor_telemetry (
    session_id, visitor_name, device_type, os, browser, screen_resolution,
    viewport_size, pixel_ratio, language, timezone, network_type, downlink_speed,
    cpu_cores, device_memory, referrer, login_time, last_active_at,
    duration_seconds, pages_viewed, actions, security_alerts, threat_level,
    device_id, login_count, login_history
  )
  SELECT p_session_id,
         COALESCE(r.visitor_name, 'Guest'),
         r.device_type, r.os, r.browser, r.screen_resolution,
         r.viewport_size, r.pixel_ratio, r.language, r.timezone, r.network_type,
         r.downlink_speed, r.cpu_cores, r.device_memory, r.referrer,
         COALESCE(r.login_time, now()),
         COALESCE(r.last_active_at, now()),
         COALESCE(r.duration_seconds, 0),
         COALESCE(r.pages_viewed, '[]'::jsonb),
         COALESCE(r.actions, '[]'::jsonb),
         COALESCE(r.security_alerts, '[]'::jsonb),
         COALESCE(r.threat_level, 'normal'),
         r.device_id,
         COALESCE(r.login_count, 1),
         COALESCE(r.login_history, '[]'::jsonb)
    FROM jsonb_populate_record(null::public.visitor_telemetry, v_payload) r
  ON CONFLICT (session_id) DO UPDATE
    SET visitor_name      = COALESCE(EXCLUDED.visitor_name, public.visitor_telemetry.visitor_name),
        device_type       = COALESCE(EXCLUDED.device_type, public.visitor_telemetry.device_type),
        os                = COALESCE(EXCLUDED.os, public.visitor_telemetry.os),
        browser           = COALESCE(EXCLUDED.browser, public.visitor_telemetry.browser),
        screen_resolution = COALESCE(EXCLUDED.screen_resolution, public.visitor_telemetry.screen_resolution),
        viewport_size     = COALESCE(EXCLUDED.viewport_size, public.visitor_telemetry.viewport_size),
        pixel_ratio       = COALESCE(EXCLUDED.pixel_ratio, public.visitor_telemetry.pixel_ratio),
        language          = COALESCE(EXCLUDED.language, public.visitor_telemetry.language),
        timezone          = COALESCE(EXCLUDED.timezone, public.visitor_telemetry.timezone),
        network_type      = COALESCE(EXCLUDED.network_type, public.visitor_telemetry.network_type),
        downlink_speed    = COALESCE(EXCLUDED.downlink_speed, public.visitor_telemetry.downlink_speed),
        cpu_cores         = COALESCE(EXCLUDED.cpu_cores, public.visitor_telemetry.cpu_cores),
        device_memory     = COALESCE(EXCLUDED.device_memory, public.visitor_telemetry.device_memory),
        referrer          = COALESCE(EXCLUDED.referrer, public.visitor_telemetry.referrer),
        login_time        = COALESCE(EXCLUDED.login_time, public.visitor_telemetry.login_time),
        last_active_at    = COALESCE(EXCLUDED.last_active_at, public.visitor_telemetry.last_active_at),
        duration_seconds  = COALESCE(EXCLUDED.duration_seconds, public.visitor_telemetry.duration_seconds),
        pages_viewed      = COALESCE(EXCLUDED.pages_viewed, public.visitor_telemetry.pages_viewed),
        actions           = COALESCE(EXCLUDED.actions, public.visitor_telemetry.actions),
        security_alerts   = COALESCE(EXCLUDED.security_alerts, public.visitor_telemetry.security_alerts),
        threat_level      = COALESCE(EXCLUDED.threat_level, public.visitor_telemetry.threat_level),
        device_id         = COALESCE(EXCLUDED.device_id, public.visitor_telemetry.device_id),
        login_count       = COALESCE(EXCLUDED.login_count, public.visitor_telemetry.login_count),
        login_history     = COALESCE(EXCLUDED.login_history, public.visitor_telemetry.login_history);
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_visitor_telemetry(
  p_mode text,
  p_device_id text DEFAULT NULL,
  p_name text DEFAULT NULL
)
RETURNS SETOF public.visitor_telemetry
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF p_mode = 'admin_owner' THEN
    RETURN QUERY
      SELECT * FROM public.visitor_telemetry t
       WHERE t.visitor_name IN ('manoharorignal', 'Manohar', 'manohar', 'pvcmanohar')
       ORDER BY t.login_count DESC NULLS LAST, t.last_active_at DESC NULLS LAST
       LIMIT 25;
  ELSIF p_mode = 'admin_user' THEN
    RETURN QUERY
      SELECT * FROM public.visitor_telemetry t
       WHERE t.visitor_name ILIKE p_name
       ORDER BY t.login_count DESC NULLS LAST, t.last_active_at DESC NULLS LAST
       LIMIT 25;
  ELSIF p_mode = 'initial_guest' THEN
    RETURN QUERY
      SELECT * FROM public.visitor_telemetry t
       WHERE t.device_id = p_device_id
         AND t.visitor_name ILIKE 'Guest (%'
       ORDER BY t.last_active_at DESC NULLS LAST
       LIMIT 5;
  ELSIF p_mode = 'named' THEN
    RETURN QUERY
      SELECT * FROM public.visitor_telemetry t
       WHERE t.visitor_name ILIKE (p_name || '%')
       ORDER BY t.login_time ASC
       LIMIT 200;
  END IF;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.write_visitor_telemetry(text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.write_visitor_telemetry(text, jsonb, boolean) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.lookup_visitor_telemetry(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_visitor_telemetry(text, text, text) TO anon, authenticated;

DROP POLICY IF EXISTS "allow read telemetry" ON public.visitor_telemetry;
DROP POLICY IF EXISTS "public can insert telemetry" ON public.visitor_telemetry;
DROP POLICY IF EXISTS "public can update telemetry" ON public.visitor_telemetry;
DROP POLICY IF EXISTS "authenticated can delete telemetry" ON public.visitor_telemetry;

CREATE POLICY "Superuser can read telemetry"
  ON public.visitor_telemetry FOR SELECT
  TO authenticated
  USING (public.is_portfolio_superuser());

CREATE POLICY "Superuser can insert telemetry"
  ON public.visitor_telemetry FOR INSERT
  TO authenticated
  WITH CHECK (public.is_portfolio_superuser());

CREATE POLICY "Superuser can update telemetry"
  ON public.visitor_telemetry FOR UPDATE
  TO authenticated
  USING (public.is_portfolio_superuser())
  WITH CHECK (public.is_portfolio_superuser());

CREATE POLICY "Superuser can delete telemetry"
  ON public.visitor_telemetry FOR DELETE
  TO authenticated
  USING (public.is_portfolio_superuser());

-- ----------------------------------------------------------------------------
-- 7. certificate_views: public insert only; editors/superusers read & manage
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Certificate views select" ON public.certificate_views;

CREATE POLICY "Editors can read certificate views"
  ON public.certificate_views FOR SELECT
  TO authenticated
  USING (public.is_portfolio_editor_or_superuser());

CREATE POLICY "Editors can update certificate views"
  ON public.certificate_views FOR UPDATE
  TO authenticated
  USING (public.is_portfolio_editor_or_superuser())
  WITH CHECK (public.is_portfolio_editor_or_superuser());

CREATE POLICY "Editors can delete certificate views"
  ON public.certificate_views FOR DELETE
  TO authenticated
  USING (public.is_portfolio_editor_or_superuser());

DROP POLICY IF EXISTS "Certificate views insert" ON public.certificate_views;

CREATE POLICY "Certificate views insert"
  ON public.certificate_views FOR INSERT
  TO anon, authenticated
  WITH CHECK (char_length(coalesce(session_id, '')) BETWEEN 1 AND 128);

-- ----------------------------------------------------------------------------
-- 8. Storage: portfolio-media writes restricted to editors/superusers
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow Deletes" ON storage.objects;
DROP POLICY IF EXISTS "Allow Updates" ON storage.objects;
DROP POLICY IF EXISTS "Allow Uploads" ON storage.objects;

CREATE POLICY "Portfolio editors can upload media"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'portfolio-media' AND public.is_portfolio_editor_or_superuser());

CREATE POLICY "Portfolio editors can update media"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'portfolio-media' AND public.is_portfolio_editor_or_superuser())
  WITH CHECK (bucket_id = 'portfolio-media' AND public.is_portfolio_editor_or_superuser());

CREATE POLICY "Portfolio editors can delete media"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'portfolio-media' AND public.is_portfolio_editor_or_superuser());

-- ----------------------------------------------------------------------------
-- 9. Admin-user creation RPC: superuser only (function also self-checks)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.create_or_update_admin_user(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_or_update_admin_user(text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_or_update_admin_user(text, text, text) TO authenticated;

-- Trigger/event-trigger helper functions are never called directly.
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- Defense in depth: anon never needs table-level write grants on admin_roles
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.admin_roles FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.portfolio_documents FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.certificates FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.personal_items FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.keep_alive FROM anon;

COMMIT;
