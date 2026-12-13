# B737 Classic Unified Gateway

This directory contains the Node.js session/authentication gateway, crew-room
WebSocket backend, PostgreSQL integration, reference-data loaders, static
support assets, runtime assets, and the gateway validation suite.

The full simulator UI and its system/model sources remain in the repository
root and are loaded from the canonical `main` branch. This gateway supplies
the protected same-origin entry point, authenticated sessions, and multi-user
crew-room synchronization.

## Local validation

Requirements: Node.js 22 (Node.js 20+ is supported) and a reachable PostgreSQL
database.

```sh
cd gateway
npm install --ignore-scripts --no-audit --no-fund
npm run check
npm start
```

## Protected runtime configuration

Set real values only in the selected hosting provider's secret manager. Never
commit live values:

- `DATABASE_URL`: PostgreSQL connection URL.
- `PORT`: listener port (may be provided by the host).
- `NODE_ENV=production`: enables secure cookie behavior.
- `LAB_USER`: optional legacy guest account name (defaults to `Ali.m`).
- `LAB_PASSWORD_SCRYPT`: optional scrypt verifier for legacy guest accounts.
  No built-in password verifier is shipped in this source.
- `LAB_TAREGH_PASSWORD_SCRYPT`: scrypt verifier for the unlimited owner account.
- `LAB_ADDITIONAL_USERS_JSON`: optional JSON map of account names to scrypt
  verifiers.
- `CREW_ORIGIN`: public HTTPS origin used by crew-room transport.
- `GITHUB_SOURCE_TOKEN`: read-only token for repository contents when the
  source repository is private. Grant only the minimum read access needed.
- `LAB_AIRWAY_DHN_VERIFIED` and `LAB_AIRWAY_DHN_ROUTE_POINTS_V1`: optional
  owner-supplied route-reference data.
- `CDU_SG_IMPORT_PART_*` and `IRAN_NAVDATA_V2_PART_*`: optional private
  reference-data import chunks and count/checksum metadata.

These names are an inventory, not values. Password verifiers, database
credentials, user/session records, and owner-supplied navigation payloads
must remain outside source control.

## Hosting boundary

GitHub is the canonical source repository and CI system. It does not host this
long-running Node.js server or provide the application's persistent PostgreSQL
service. Production use therefore requires a separately selected Node.js host
and PostgreSQL destination. This source-only port does not deploy the service.

Keep the old Railway runtime and database intact until a replacement is
deployed, imported, and independently verified. This is a training tool, not
an approved flight-operations system or substitute for aircraft manuals.
