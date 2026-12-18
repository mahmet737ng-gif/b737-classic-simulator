# CDU/FMC stages 2–4 — incremental simulator update (2026-12-18)

- Navigation database deliberately unchanged.
- Reuse FPPM 400/22K and existing FCOM trajectories; no new manual tables transcribed. Climb/descent continuation is a training estimate and non-native model provenance remains explicit.
- Executed DES FORECAST ISA deviation is applied to descent airspeed/time/fuel predictions; Fahrenheit differences use 5/9, not absolute temperature conversion. No aircraft sensor or actuator overrides.
- QRH VREF from the existing Calculator data is exposed only for an exact airframe/rating and source-qualified lookup, then projected by the FMC to both CDU APP REF pages. Unsupported data remain unavailable. A changed landing weight never reuses a stale calculated speed. No new QRH numbers created.
- Existing APP REF field locations and generic editing remain; no replacement for unavailable GA N1 or ILS frequency. Remaining work includes full takeoff/landing and climb coverage, complete field/LSK validation, all-model source reconciliation and browser QA.
- Simulation only, not for real flight planning.

## Follow-up
- Reuse all seven QRH normal VREF/CLB/GA source banks. Actual bleed/anti-ice/engine evidence is required for QRH N1; no unknown-to-off substitution. GA N1 appears on APP REF. The existing N1 LIMIT and TO N1 owners stay intact.
- Predicted landing gross weight now uses executed-route destination fuel + ZFW when available. Manual reference takes priority; stale MOD calculations are suppressed.
- Existing AFM partial trace is exposed as explicit simulator-only VR/V2 advisory for 737-300 20K; pilot acceptance is required; V1 stays manual. No runway/obstacle certification or source chart upgrades. No AFM extrapolation outside table support.
- ECON cruise uses a common approximate fuel/time objective, respects manual/LRC selections and bounds. Descent fuel remains a time-anchored training estimate, not a transcribed fuel table.
- Nine model/rating route predictions passed local module smoke tests; browser release QA now checks the actual QRH bank and both CDU projections. Native 300/500 FCOM and 400 FPPM are not equivalent to dedicated source data for every rating; proxies remain explicitly labeled. Further source digitization, full field/LSK audit and 737-400 OEI remain outstanding. Navigation untouched.

## Climb page and economy follow-up
- Classic FCTM printed folios 3.3–3.4 (2001) describe approximate max-rate and max-angle speed selection. The implementation reuses Unified's existing training clean-speed calibration, applies speed limits and exposes both references on the CLB page. MAX RATE/MAX ANGLE changes are pending until EXEC; ERASE preserves unrelated entries. This is not a certified climb-gradient or obstacle-clearance calculation.
- The economy search and trajectory fuel integrator now use the same smooth, LRC-anchored training fuel curve. Actual tabulated LRC fuel remains unchanged at the source speed.
- Normal GA/full CLB limits feed the existing N1 LIMIT display when exact variant and actual configuration are known; existing derated reference logic retained.
- Verified generated QRH runtime directly from existing compressed source: all seven variants returned VREF 15/30/40, GA N1 and CLB N1 at in-range test conditions. AFM partial VR/V2 available for all three flap selections at one in-range test condition. Browser tests added for the real emitted modules; no claim that all possible input cells have been verified.
