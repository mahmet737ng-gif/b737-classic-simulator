# CDU/FMC stages 2–4 — incremental simulator update (2026-12-18)

- Navigation database deliberately unchanged.
- Reuse FPPM 400/22K and existing FCOM trajectories; no new manual tables transcribed. Climb/descent continuation is a training estimate and non-native model provenance remains explicit.
- Executed DES FORECAST ISA deviation is applied to descent airspeed/time/fuel predictions; Fahrenheit differences use 5/9, not absolute temperature conversion. No aircraft sensor or actuator overrides.
- QRH VREF from the existing Calculator data is exposed only for an exact airframe/rating and source-qualified lookup, then projected by the FMC to both CDU APP REF pages. Unsupported data remain unavailable. A changed landing weight never reuses a stale calculated speed. No new QRH numbers created.
- Existing APP REF field locations and generic editing remain; no replacement for unavailable GA N1 or ILS frequency. Remaining work includes full takeoff/landing and climb coverage, complete field/LSK validation, all-model source reconciliation and browser QA.
- Simulation only, not for real flight planning.
