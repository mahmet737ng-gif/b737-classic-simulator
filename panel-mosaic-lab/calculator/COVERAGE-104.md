# QRH Calculator follow-through — release 104

Only the seven 737-300/300W/500/500W configurations, for simulator training,
with no substitutions across variants.

- **Driftdown/LRC fuel and time** now combines the printed wind conversion,
  fuel and time charts in one calculation. Direct air-distance input can
  bypass the wind conversion. The output is for cruise at driftdown level-off
  altitude and already includes APU fuel; no second allowance is added.
- **OEI LRC control and capability** can apply the published per-variant
  anti-ice altitude penalty and the separate published APU fuel-flow
  allowance. Blank capability cells still reject a result.
- **Brake energy / cooling** supports direct corrected speed, indicated
  speed with chart wind correction, and the published ground-speed entry.
  It can display reference energy without inventing a missing reverse/braking
  correction. **Category A BTI** uses only printed numbered cells, distinguishes
  source status ranges, and refuses the overlapping 6.3 boundary.
- **Partial exact cells:** PDF 629 (60 t, 15,000 ft) returns the verified N1
  and fuel flow, not the damaged IAS. PDF 687 (52 t, 27,000 ft) returns
  IAS, Mach and fuel flow, not the missing N1. Interpolation through either
  incomplete cell remains blocked.

The same-variant alternate operator material did not resolve the MCT Initial
decimal anomaly or the MCT OEI anomalies. The current source still does not
establish an applicable 300W/20K maneuver table or either 300/20K UAS
go-around table. No replacement numbers are inferred.

An original 737-33V AFM was identified. Printed worked examples form a
separate private regression set, not a calculator endpoint. General 737-300
takeoff calculation still requires chart digitization, validation and
airframe/engine modification effectivity. Applicable 737-500 and winglet
takeoff sources remain unverified. No private AFM assets are part of Pages.
