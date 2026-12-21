-- Deliberately refuses any target other than the established fictitious DB.
BEGIN;
DO $$ BEGIN
  IF current_database() <> 'arthur_ficticio' OR current_user <> 'arthur_qa_owner' THEN
    RAISE EXCEPTION 'Google OAuth setup only allowed in arthur_ficticio';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS arthur_auth_qa;
REVOKE ALL ON SCHEMA arthur_auth_qa FROM PUBLIC;
CREATE TABLE IF NOT EXISTS arthur_auth_qa.google_identity (
  tenant_id text NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  subject uuid NOT NULL PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id)
);
REVOKE ALL ON arthur_auth_qa.google_identity FROM PUBLIC;
GRANT USAGE ON SCHEMA arthur_auth_qa TO arthur_render_preview_qa;
GRANT SELECT, INSERT ON arthur_auth_qa.google_identity TO arthur_render_preview_qa;
COMMIT;
