# Render cutover preparation

The root render.yaml defines the Node.js gateway, not the database. It is
intentionally not a one-click database-and-app provisioning flow: starting
the gateway creates tables, which would violate the empty-target restore
gate. Create PostgreSQL 18 separately in Frankfurt, perform a private
restore rehearsal and compare the schema, counts and checksums, then deploy
the gateway using the imported database. Never give the new service a
production Railway DATABASE_URL as its destination.

Render compute plan 1c-2g is an initial paid capacity proposal, not an
approved purchase or measured production sizing. Verify the plan and price
before creating resources, and benchmark startup memory and crew traffic.
Use one process because live room state is currently process-local. Disable
automatic deployments during the migration. Database restore access should
be restricted to the trusted migration client and disabled afterward.

Configure the destination DATABASE_URL and exact HTTPS CREW_ORIGIN in the
Render secret/environment manager; configure owner and existing user
verifiers and optional private data import variables securely. Never put
them in the GitHub repository. Do not copy private navdata into public
Pages. Existing database-stored account verifiers must be preserved and
exposed credentials rotated when appropriate.

The current gateway contains a packaged runtime; a passing Pages deployment
does not prove the authenticated gateway serves the same revision. Compare
protected runtime hashes and exercise login and two real cockpit browser
sessions on the destination before switching any traffic.

The Render service and database have not been created by this commit.
Railway must remain intact until the destination restore, protected runtime
and production acceptance gates in RAILWAY_CUTOVER_2026-12-15.md pass.
