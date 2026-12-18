# Stages 5–7: simulator guidance integrity

FCOM source: SHI 4.10.13 (LNAV capture), 11.31.35–42 (path descent), 11.31.49 (engine-out advisory). No operational aircraft use.

- LNAV: same-revision mismatched executed source is inhibited; loss of position/power discards conditional crossing samples. Capture check uses airplane heading, and FCC refuses explicit loss of capture. Existing SID/STAR, directed turns, DME/radial, holds, discontinuities and wind correction are retained.
- VNAV: unknown/zero/single engine state cannot grant normal vertical authority; explicit invalid engagement is rejected. Final simulated FCC altitude/rate obeys current MCP altitude. Hold flight no longer commands a change merely because MCP altitude changed. Existing climb speed and descent path models remain training approximations. No claim of full OEM mode equivalence.
- Engine out: existing exact-variant QRH result is qualified by actual failed side and executed route; complete route ETA/fuel and reserve warnings feed CDU and PROGRESS. Hypothetical selection remains advisory only. Vectors, discontinuities, missing chart inputs and 737-400 outside the QRH bank cannot yield a fabricated trip. No automatic engine failure or VNAV driftdown.
- Direct module regression: 4 targeted tests passed before commit. Existing broader browser, route replay and plant tests still need current-commit CI. Diversion uses an executed destination, not a new unverified airport recommendation function. Source data/NavRTE and Railway untouched.

## Follow-up
- CLB ENG OUT page is separately accessible and returns to CLB. CRZ retains the FCOM information-only layout, with actual destination ETA/fuel in PROGRESS rather than additional pseudo-FCOM fields. Unsupported OEI climb schedules remain unavailable. For native 737-400 FPPM/FCOM altitude tables with known configuration, only MAX ALT REF may be populated; no fabricated MCT, speed or trip data.
- Added focused tests and earlier LNAV/VNAV replay tests to Pages build, pending current CI results.

- SPD DES selection and EXEC are distinct from PATH; simulated descent pitch uses speed error/observed excess power and MCP floor, with deceleration at the entered speed restriction. No automatic reversion. Existing PATH remains default. Early-descent DES NOW and missing-path speed descent are not yet qualified.

- Release replay initially passed 12/13; the former PTH authority fixture had MCP 24,000 while descending from 13,000 to 9,000. That contradictory command is now correctly inhibited. Corrected fixture MCP to 9,000 for the actual PTH authority test, preserving the separate explicit MCP-inhibit regression. Current release validation pending.

## DES NOW and speed-only descent follow-up
- FCOM 11.43.7–8: DES NOW is a scoped, pending CDU transaction, effective only after EXEC; early PATH descent approximately 1000 fpm until interception, and SPD descent with known executed fixed leg and explicit descent intent can operate without E/D. MCP/active lower constraint protects level-off. No invented vertical path or destination forecast.

## 737-400 supplementary source bank
- Added same-rating FCOM 737-400/22K PI.33 (PDF 585–593) and 23.5K PI.23 (PDF 553–561) drift, LRC capability/control, MCT and diversion data. Native source cells and missing entries remain separate from modeled outputs; 22K combined drift range uses interpolated readable endpoints and a training wind conversion (explicit TRAINING_ESTIMATE). No QRH calculator changes. Continuous OEI energy model now accepts these supplemental sources through the same actual failed-side interface. Source-limited conditions remain unavailable; no claim of operational or net-obstacle performance.
