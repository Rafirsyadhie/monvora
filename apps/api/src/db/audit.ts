/**
 * Access-control audit of the database: read-only queries that check the
 * guarantees the app relies on. Used by the test suite (against a database
 * built from the migrations) and by `npm run db:audit` (against Supabase).
 */

export type Query = (text: string) => Promise<Record<string, unknown>[]>;

export interface AuditCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/** Tables only the server touches: RLS on and no policies, so users get nothing. */
export const SERVER_ONLY_TABLES = ['exchange_rate_days', 'rate_limits'];
/** Shared reference data users may read but never write. */
export const READ_ONLY_TABLES = ['exchange_rates'];

const list = (rows: Record<string, unknown>[], key: string) =>
  rows.map((r) => String(r[key])).sort();

export async function auditAccess(query: Query): Promise<AuditCheck[]> {
  const checks: AuditCheck[] = [];
  const check = (name: string, problems: string[], okDetail: string) =>
    checks.push({ name, ok: problems.length === 0, detail: problems.join('; ') || okDetail });

  const tables = list(
    await query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'app' and c.relkind = 'r'`,
    ),
    'relname',
  );
  const noRls = list(
    await query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'app' and c.relkind = 'r' and not c.relrowsecurity`,
    ),
    'relname',
  );
  check('Row-level security on every app table', noRls, `${tables.length} tables`);

  const policies = await query(
    `select tablename, policyname, cmd, qual from pg_policies where schemaname = 'app'`,
  );
  const byTable = new Map<string, Record<string, unknown>[]>();
  for (const p of policies) {
    const t = String(p.tablename);
    byTable.set(t, [...(byTable.get(t) ?? []), p]);
  }
  const userTables = tables.filter(
    (t) => !SERVER_ONLY_TABLES.includes(t) && !READ_ONLY_TABLES.includes(t),
  );
  const notOwned = userTables.filter((t) => {
    const ps = byTable.get(t) ?? [];
    return !ps.some((p) => p.cmd === 'ALL' && String(p.qual).includes('auth.uid()'));
  });
  check(
    'Owner-only policy on every user table',
    notOwned.map((t) => `${t}: no owner policy`),
    `${userTables.length} tables`,
  );
  const extraPolicies = SERVER_ONLY_TABLES.filter((t) => byTable.has(t));
  check(
    'Server-only tables have no user policies',
    extraPolicies.map((t) => `${t} has a policy`),
    SERVER_ONLY_TABLES.join(', '),
  );
  const writable = READ_ONLY_TABLES.filter((t) =>
    (byTable.get(t) ?? []).some((p) => p.cmd !== 'SELECT'),
  );
  check(
    'Reference tables are read-only for users',
    writable.map((t) => `${t} has a write policy`),
    READ_ONLY_TABLES.join(', '),
  );

  const anonGrants = await query(
    `select table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'app' and grantee in ('anon', 'PUBLIC')`,
  );
  const anonUsage = await query(`select has_schema_privilege('anon', 'app', 'usage') as usage`);
  check(
    'The anon role has no access to app',
    [
      ...anonGrants.map((g) => `anon ${String(g.privilege_type)} on ${String(g.table_name)}`),
      ...(anonUsage[0]?.usage ? ['anon has USAGE on schema app'] : []),
    ],
    'no grants, no schema usage',
  );

  const definers = await query(
    `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.prosecdef`,
  );
  check('No SECURITY DEFINER functions in app', list(definers, 'proname'), 'none');

  // Supabase-only checks (skipped on a plain Postgres).
  const isSupabase =
    (await query(`select to_regclass('storage.buckets') is not null as present`))[0]?.present ===
    true;
  if (isSupabase) {
    const config = await query(
      `select coalesce(array_to_string(rolconfig, ' '), '') as config
       from pg_roles where rolname = 'authenticator'`,
    );
    const schemas = /pgrst\.db_schemas=([^ ]+)/.exec(String(config[0]?.config ?? ''))?.[1] ?? '';
    check(
      'The app schema is not exposed by the Data API',
      schemas.split(',').some((s) => s.trim() === 'app') ? [`exposed schemas: ${schemas}`] : [],
      schemas ? `exposed: ${schemas}` : 'default exposed schemas',
    );
    const publicNoRls = await query(
      `select tablename from pg_tables where schemaname = 'public' and not rowsecurity`,
    );
    check(
      'Tables in public have row-level security',
      list(publicNoRls, 'tablename').map((t) => `public.${t} without RLS`),
      'none without RLS',
    );
    const buckets = await query(`select id from storage.buckets where public`);
    check('No public storage buckets', list(buckets, 'id'), 'none');
  }
  return checks;
}
