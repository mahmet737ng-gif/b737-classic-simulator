# GitHub-only migration record — 2026-12-14

## Target operating rule

- GitHub repository: `mahmet737ng-gif/b737-classic-simulator`
- Canonical development branch: `main`
- Canonical baseline inspected on 2026-12-14: `139eed7ac4fd5df645fdef960835e125fa13a3f7`
- New work after this migration begins must be committed to GitHub first. Do not treat Railway as the development source of truth.
- Do not delete Railway resources until the complete application/data/configuration inventory has been exported, restored elsewhere, and verified.

## Railway inventory observed

Project: `ata24-electrical-bench`  
Environment: `production`

| Resource | Name | State at inspection |
|---|---|---|
| Application service | `ata24-review-gateway` | Live; latest observed deployment SUCCESS |
| Database service | `Postgres` | Live; PostgreSQL 18 |
| Database volume | `postgres-volume` | 500 MB provisioned; about 117 MB used |
| Object-storage buckets | — | None found |
| Railway environments | `production` | One environment found |

Latest observed application deployment:
- Deployment: `89c0bf3a-55a0-485c-b8f7-3007c085f343`
- Date: 2026-11-29
- Status: `SUCCESS`
- Deployed branch: `unified-engine-out-final10-20261125`
- Deployed commit: `33f883b0eb10c2914762af0e838627f43a61a6e7`

The deployed branch is already present in GitHub. It is not the same as the current `main` branch: comparison against `main` showed a diverged history (550 commits ahead and 1,327 behind). The older deployment branch must not be merged wholesale into `main`; its diff includes broad removals of files and workflows that exist on the current main branch. Preserve it as a historical deployment reference and port only reviewed, still-needed backend components.

## Database inventory (metadata only)

The live PostgreSQL database reported approximately 9 MB of logical database data and the following application tables:

| Table | Approximate live rows |
|---|---:|
| `unified_member_events` | 42 |
| `unified_member_devices` | 6 |
| `ata24_devices` | 6 |
| `unified_members` | 3 |
| `unified_crew_rooms` | 2 |
| `unified_iran_navdata_v2` | 1 |
| `ata24_navdata` | 1 |
| `unified_security_state` | 1 |
| `unified_crew_accounts` | 1 |
| `unified_security_events` | 0 |

All reported indexes were valid. Database stats showed PostgreSQL 18.0.7, no blocked queries, and a 99.99% cache-hit rate at the time of inspection.

**Important:** these are metadata and row counts, not a database export. No database rows, user credentials, password verifiers, sessions, invitation hashes, device identifiers, or private navigation payloads have been copied into this repository.

## Existing backup and export blocker

- An existing Railway volume backup was found: `Pre-Security-Patch Backup`, created 2026-12-12, reported size 117 MB, expiry 2027-01-11.
- A new manual backup was attempted on 2026-12-14 but Railway rejected it because manual backups require a Pro workspace. No new backup was created.
- The existing backup remains on Railway and is not an export into GitHub.
- The connected Railway read interface withheld environment-variable values and did not expose a SQL/pg_dump export operation. Therefore the database dump and private environment values are still outstanding.
- The database and its volume must remain intact until a fresh logical export (for example, a verified `pg_dump`) has been imported into the chosen replacement and row counts/checksums have been compared.

## Environment configuration inventory (names only)

Application variables observed:
- `DATABASE_URL`
- `CDU_SG_IMPORT_PART_00` … `CDU_SG_IMPORT_PART_08`, count and SHA-256 metadata
- `IRAN_NAVDATA_V2_PART_00` … `IRAN_NAVDATA_V2_PART_24`, count and SHA-256 metadata
- `LAB_ACCOUNTS_RELEASE`
- `LAB_ADDITIONAL_USERS_JSON`
- `LAB_AIRWAY_DHN_ROUTE_POINTS_V1`
- `LAB_AIRWAY_DHN_VERIFIED`
- `LAB_TAREGH_PASSWORD_SCRYPT`
- `NODE_ENV`, `PORT`

Database variables also include the PostgreSQL connection settings and password variables. **Values are intentionally not recorded here.** Never commit live credentials, password verifiers, database URLs, private airway data, or session secrets to Git—even after the repository is made private. Use GitHub Actions secrets or another secret manager for runtime credentials, and keep data exports encrypted with access restricted.

## Security work required before any public-to-private or hosting change is called complete

1. Change repository visibility to **Private** in GitHub settings. The connected GitHub integration used for this inspection can read and write repository files but does not expose a repository-visibility mutation action; visibility has not been changed by this migration record.
2. Review public Git history for credentials and private data. A gateway source branch contains a built-in fallback password verifier; treat it as potentially exposed, remove the fallback from future code, and rotate the affected verifier before re-enabling any login service.
3. Keep user passwords out of Git. In the future selective-access design, store salted password verifiers in a secret store or a protected database, not in source files or committed configuration.
4. Review the public GitHub Pages deployment separately. Making the source repository private does not by itself prove that an already-published Pages site or previously cached assets are private.

## Remaining migration checklist

- [ ] Make the repository private and review existing public exposure.
- [ ] Preserve the deployed GitHub branch and its commit history as an archive/reference.
- [ ] Port the required gateway/backend functionality onto a reviewed branch based on current `main`; do not merge the divergent deployment branch wholesale.
- [ ] Export the live PostgreSQL database to an encrypted, access-restricted backup outside the Railway volume.
- [ ] Restore the database into the selected replacement and verify schema, row counts, and data checksums.
- [ ] Export all non-secret configuration and securely re-provision runtime secrets.
- [ ] Move private navdata and CDU-SG import payloads to a controlled, versioned storage location; do not put private values in source control.
- [ ] Validate application startup, health checks, session/login flows, crew-room state, device registration, navdata relay, and the complete Unified UI.
- [ ] Disable Railway deploy triggers only after the GitHub-hosted replacement is verified.
- [ ] Delete the Railway application service, PostgreSQL service, volume, and project only after the replacement is verified and a separately retained backup exists.

## Current status

**Migration started; not complete.** The current GitHub repository already contains the simulator source and the Railway deployment branch. The live Railway application, PostgreSQL data, live environment values, and domain are still on Railway. No Railway resources have been deleted, and no secret values have been committed.
