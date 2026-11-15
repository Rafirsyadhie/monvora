-- Request handlers switch to the `authenticated` role (see src/db/rls.ts) so
-- row-level security applies. The role needs table privileges for that; RLS
-- policies then restrict it to the signed-in user's own rows.
-- The `app` schema is NOT in Supabase's exposed Data API schemas, so these
-- grants do not make the tables reachable with the public key.
GRANT USAGE ON SCHEMA "app" TO "authenticated";
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "app" TO "authenticated";
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA "app" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "authenticated";
--> statement-breakpoint
REVOKE ALL ON SCHEMA "app" FROM "anon";
