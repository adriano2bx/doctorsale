-- Trigger-only SECURITY DEFINER helpers must not be attachable by arbitrary roles
-- to caller-owned temporary tables. The trigger itself continues to run as owner.
REVOKE ALL ON FUNCTION public.access_grant_dashboard_to_master() FROM PUBLIC;
