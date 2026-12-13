# GitHub-only migration status — 2026-12-14

## Source-code port

The live gateway source branch
`unified-engine-out-final10-20261125` at commit
`33f883b0eb10c2914762af0fcf79bc0f612fbc2b` was ported as an isolated
`gateway/` subtree based on current `main`. PR #97 was merged successfully
on 2026-12-14; merge commit: `e398f39151949cbd075e28336f9ad3547fa4fbe4`. The original deployed
branch is intentionally not merged wholesale because it has diverged heavily
from the current simulator repository.

The port retains the gateway server, crew-room backend, PostgreSQL adapters,
runtime/static assets, and validation tests. Railway-specific deployment
configuration is excluded. The code is made host-neutral, the built-in
fallback password verifier is removed, and optional authenticated GitHub
source reads are supported for a private repository. Runtime secrets and
private navigation/import payloads are not committed.

## What this does not migrate

- The live PostgreSQL database, its volume, account records, crew rooms,
  device/session state, security state, and private navigation payloads.
- Environment-variable values or protected password verifiers.
- A production Node.js host, persistent PostgreSQL service, DNS, or TLS.
- Repository visibility. The repository remains public until changed in
  GitHub repository settings.

GitHub is source control and CI here; GitHub Pages/Actions do not replace the
long-running Node.js gateway plus persistent PostgreSQL service.

## Live Railway resources — intentionally retained

Project `ata24-electrical-bench`, environment `production`:
- Gateway service `ata24-review-gateway` remains live.
- PostgreSQL service `Postgres` remains live.
- PostgreSQL volume remains attached and retains approximately 116.8 MB.
- The gateway domain remains active.
- Existing backup from 2026-12-12 remains on Railway.

These resources must not be deleted until an alternate host/database is chosen,
a logical database export is restored there, row counts/checksums are verified,
secrets are re-provisioned, and authenticated UI/crew-room smoke tests pass.

## Remaining completion gates

1. Run and pass the gateway validation workflow. At the latest check,
   GitHub Actions run `49167519216` was queued and had no conclusion yet.
2. Change repository visibility to Private and review public history/Pages exposure.
3. Export the live PostgreSQL database and protected configuration without
   exposing secrets or private navigation data in Git.
4. Choose a production host and persistent PostgreSQL destination.
5. Restore/verify data and deploy the gateway from the canonical GitHub source.
6. Verify login, device limits, sessions, all cockpit routes, navigation relay,
   crew-room invite/roles, command sync, and device/admin workflows.
7. Only then decommission the Railway app, database, volume, and domain.
