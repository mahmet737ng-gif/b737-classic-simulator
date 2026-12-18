# Stages 5–7: simulator guidance integrity

FCOM source: SHI 4.10.13 (LNAV capture), 11.31.35–42 (path descent), 11.31.49 (engine-out advisory). No operational aircraft use.

- LNAV: same-revision mismatched executed source is inhibited; loss of position/power discards conditional crossing samples. Capture check uses airplane heading, and FCC refuses explicit loss of capture. Existing SID/STAR, directed turns, DME/radial, holds, discontinuities and wind correction are retained.
- VNAV: unknown/zero/single engine state cannot grant normal vertical authority; explicit invalid engagement is rejected. Final simulated FCC altitude/rate obeys current MCP altitude. Hold flight no longer commands a change merely because MCP altitude changed. Existing climb speed and descent path models remain training approximations. No claim of full OEM mode equivalence.
- Engine out: existing exact-variant QRH result is qualified by actual failed side and executed route; complete route ETA/fuel and reserve warnings feed CDU and PROGRESS. Hypothetical selection remains advisory only. Vectors, discontinuities, missing chart inputs and 737-400 outside the QRH bank cannot yield a fabricated trip. No automatic engine failure or VNAV driftdown.
- Direct module regression: 4 targeted tests passed before commit. Existing broader browser, route replay and plant tests still need current-commit CI. Diversion uses an executed destination, not a new unverified airport recommendation function. Source data/NavRTE and Railway untouched.
