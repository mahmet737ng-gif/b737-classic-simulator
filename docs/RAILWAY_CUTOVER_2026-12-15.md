# Unified Railway exit — 2026-12-15

## Observed, not exported
The Railway production project still contains the gateway, PostgreSQL 18 and
a 500 MB volume (116.9 MB used). The only listed backup is the 117 MB
Pre-Security-Patch Backup of Dec 12, expiring Jan 11 2027. A new manual
backup was rejected by the plan. No production data was exported.

## Selected replacement (not provisioned)
Render Web Service, Node.js 22, one always-on instance, and Render Postgres
18 in the same region. Deploy from main, root directory gateway, build
`npm install --ignore-scripts --no-audit --no-fund && npm run check`,
start `npm start`, health path /healthz. Disable automatic cutover until
the import is verified. Set NODE_ENV=production, DATABASE_URL (internal
destination URL), CREW_ORIGIN (exact final HTTPS origin), and private runtime
variables through the host's secret manager. Do not copy secrets into Git.
Review paid capacity, backup retention and domain before provisioning.
Source runtime packaging and live protected UI need independent verification;
public GitHub Pages is a standalone trial, not the authenticated backend.

## Data copy and verification
1. Prepare separate private libpq service entries named unified-source and
   unified-target, PostgreSQL 18 clients and an offline age key. The source
   and target must be different servers. Use TLS and secret-managed passwords.
2. On trusted equipment outside GitHub, run
   `bash gateway/migration/transfer-db.sh export /private/backup.dump.age`.
   Save the encrypted backup and checksum independently of both hosts.
3. Restore only into an empty destination with
   `bash gateway/migration/transfer-db.sh restore /private/backup.dump.age`.
   Do a rehearsal first. For final cutover, quiesce source writes before the
   export, keep them stopped, repeat with a fresh archive and empty target.
4. Compare sorted table identifiers, counts, and SHA-256 reports using
   `PGSERVICE=unified-source psql -X -qAt -f gateway/migration/verify-data.sql`
   and the same command with unified-target. Keep reports private. Separately
   verify schema, indexes, constraints and sequence positions using pg_dump
   schema-only and PostgreSQL metadata. Verify restoration of encrypted archive
   and checksum. Report mismatch as failure, not partial success.
5. Securely transfer private navdata/SG import chunks and environment values
   from the authorized secret manager; verify their original SHA-256 metadata.
   Rotate exposed or legacy verifiers where appropriate; do not copy source
   credential values into logs, Actions artifacts or repository files.

## Production acceptance (must all pass)
- Login: invalid login rejected; owner and authorized guest login; guest
  device limit and owner exemption; revocation, logout and session expiry.
- User Panel: owner-only access, guest denied, test user create/suspend/
  reactivate, unique device history and real logs; remove test records safely.
- Navdata: authorized status, dataset checksum, airport and airway queries,
  CDU route integration; unauthorized requests rejected.
- Private Room: independent CAPT and FO accounts, invite, roles, observer
  read-only, real bidirectional MCP and overhead commands, scenario reset,
  flight/clock sync and late join/reconnect on the new host. Check command
  sequence, latency, no dropped controls; test actual two browser contexts.
- Verify protected cockpit runtime comes from intended main revision and
  assets, not an earlier compiled bundle; ensure no Railway dependencies.
- Verify new host and database restart persistence and restore test.

Only after all gates pass, retain a separately stored recoverable backup,
switch traffic, and then decommission Railway. Do not delete the database,
volume or existing backup before proof. No destructive operation is performed
by this runbook or transfer helper.
