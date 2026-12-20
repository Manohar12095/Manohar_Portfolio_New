-- ============================================================================
-- Harden public.lookup_visitor_telemetry()
--
-- The first version returned full visitor_telemetry rows to any caller:
--   * p_mode = 'named' with an empty/wildcard p_name matched every visitor
--   * p_mode = 'admin_owner' / 'admin_user' were callable by anon
--   * moderation columns (is_blocked, blocked_until, block_reason, threat_level,
--     security_alerts) and login_history emails were exposed
--
-- This version:
--   * restricts admin modes to authenticated portfolio admins
--   * escapes LIKE wildcards inside the function and rejects empty names
--   * returns only the fields the client needs for visitor de-duplication
--     (never moderation fields or emails)
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.lookup_visitor_telemetry(text, text, text);

CREATE FUNCTION public.lookup_visitor_telemetry(
  p_mode text,
  p_device_id text DEFAULT NULL,
  p_name text DEFAULT NULL
)
RETURNS TABLE (
  session_id text,
  visitor_name text,
  device_type text,
  os text,
  browser text,
  screen_resolution text,
  viewport_size text,
  pixel_ratio numeric,
  language text,
  timezone text,
  network_type text,
  downlink_speed text,
  cpu_cores integer,
  device_memory numeric,
  referrer text,
  login_time timestamptz,
  last_active_at timestamptz,
  duration_seconds integer,
  pages_viewed jsonb,
  actions jsonb,
  device_id text,
  login_count integer,
  login_history jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_name text;
  v_escaped text;
BEGIN
  IF p_mode = 'admin_owner' THEN
    IF NOT public.is_portfolio_superuser() THEN
      RETURN;
    END IF;

    RETURN QUERY
      SELECT t.session_id, t.visitor_name, t.device_type, t.os, t.browser,
             t.screen_resolution, t.viewport_size, t.pixel_ratio, t.language,
             t.timezone, t.network_type, t.downlink_speed, t.cpu_cores,
             t.device_memory, t.referrer, t.login_time, t.last_active_at,
             t.duration_seconds, t.pages_viewed, t.actions, t.device_id,
             t.login_count,
             COALESCE(
               (SELECT jsonb_agg(e - 'email')
                  FROM jsonb_array_elements(COALESCE(t.login_history, '[]'::jsonb)) e),
               '[]'::jsonb
             )
        FROM public.visitor_telemetry t
       WHERE t.visitor_name IN ('manoharorignal', 'Manohar', 'manohar', 'pvcmanohar')
       ORDER BY t.login_count DESC NULLS LAST, t.last_active_at DESC NULLS LAST
       LIMIT 25;

  ELSIF p_mode = 'admin_user' THEN
    IF NOT public.is_portfolio_editor_or_superuser() THEN
      RETURN;
    END IF;

    v_name := trim(coalesce(p_name, ''));
    IF v_name = '' OR length(v_name) > 80 THEN
      RETURN;
    END IF;
    v_escaped := replace(replace(replace(v_name, '\', '\\'), '%', '\%'), '_', '\_');

    RETURN QUERY
      SELECT t.session_id, t.visitor_name, t.device_type, t.os, t.browser,
             t.screen_resolution, t.viewport_size, t.pixel_ratio, t.language,
             t.timezone, t.network_type, t.downlink_speed, t.cpu_cores,
             t.device_memory, t.referrer, t.login_time, t.last_active_at,
             t.duration_seconds, t.pages_viewed, t.actions, t.device_id,
             t.login_count,
             COALESCE(
               (SELECT jsonb_agg(e - 'email')
                  FROM jsonb_array_elements(COALESCE(t.login_history, '[]'::jsonb)) e),
               '[]'::jsonb
             )
        FROM public.visitor_telemetry t
       WHERE t.visitor_name ILIKE (v_escaped || '%')
       ORDER BY t.login_count DESC NULLS LAST, t.last_active_at DESC NULLS LAST
       LIMIT 25;

  ELSIF p_mode = 'initial_guest' THEN
    IF p_device_id IS NULL OR length(p_device_id) < 6 OR length(p_device_id) > 128 THEN
      RETURN;
    END IF;

    RETURN QUERY
      SELECT t.session_id, t.visitor_name, t.device_type, t.os, t.browser,
             t.screen_resolution, t.viewport_size, t.pixel_ratio, t.language,
             t.timezone, t.network_type, t.downlink_speed, t.cpu_cores,
             t.device_memory, t.referrer, t.login_time, t.last_active_at,
             t.duration_seconds, t.pages_viewed, t.actions, t.device_id,
             t.login_count,
             COALESCE(
               (SELECT jsonb_agg(e - 'email')
                  FROM jsonb_array_elements(COALESCE(t.login_history, '[]'::jsonb)) e),
               '[]'::jsonb
             )
        FROM public.visitor_telemetry t
       WHERE t.device_id = p_device_id
         AND t.visitor_name ILIKE 'Guest (%'
       ORDER BY t.last_active_at DESC NULLS LAST
       LIMIT 5;

  ELSIF p_mode = 'named' THEN
    v_name := trim(coalesce(p_name, ''));
    IF v_name = '' OR length(v_name) > 80 THEN
      RETURN;
    END IF;
    v_escaped := replace(replace(replace(v_name, '\', '\\'), '%', '\%'), '_', '\_');

    RETURN QUERY
      SELECT t.session_id, t.visitor_name, t.device_type, t.os, t.browser,
             t.screen_resolution, t.viewport_size, t.pixel_ratio, t.language,
             t.timezone, t.network_type, t.downlink_speed, t.cpu_cores,
             t.device_memory, t.referrer, t.login_time, t.last_active_at,
             t.duration_seconds, t.pages_viewed, t.actions, t.device_id,
             t.login_count,
             COALESCE(
               (SELECT jsonb_agg(e - 'email')
                  FROM jsonb_array_elements(COALESCE(t.login_history, '[]'::jsonb)) e),
               '[]'::jsonb
             )
        FROM public.visitor_telemetry t
       WHERE t.visitor_name ILIKE (v_escaped || '%')
       ORDER BY t.login_time ASC
       LIMIT 100;
  END IF;

  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_visitor_telemetry(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_visitor_telemetry(text, text, text) TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
