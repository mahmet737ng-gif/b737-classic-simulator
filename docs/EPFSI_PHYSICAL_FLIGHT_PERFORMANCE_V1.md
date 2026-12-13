# EP-FSI physical flight-performance model

## Scope
Training-only model for EP-FSI, serial 29340, CFM56-3B-1 rated 20,000 lbf. It connects observed engine-running/N1 telemetry, pressure-altitude/OAT atmosphere, compressible IAS/CAS-to-TAS pitot-static conversion, weight, bank/load factor, actual trailing-edge flap position and actual landing-gear state to thrust, drag, longitudinal acceleration, available excess power, achievable positive rate of climb and inferred stall speed.

## Grounded source data
- Existing EP-FSI performance module identifies registration EP-FSI, serial 29340, CFM56-3B-1, 20K rating and AFM R32 Section 4.2 Page 6; it explicitly states that complete approved N1 curve lookups are not present.
- Publicly accessible 737-300 AFM material gives the configuration sequence for OEI takeoff climb: first segment gear down, second segment gear up, then flap retraction and final/enroute climb clean. It is a different engine variant and is used only as qualitative configuration corroboration, not EP-FSI numeric data.
- Public 737-300/CFM56-3B1 indicative performance reports ceiling FL370 and climb rates reducing with altitude; these are broad plausibility checks, not EP-FSI AFM tables.

## Inferred parameters (not AFM values)
Clean parasite drag coefficient, induced drag factor, incremental gear/flap drag, thrust lapse with density/Mach, N1-to-thrust exponent, and CLmax schedule are explicit engineering assumptions in engine/flight/epfsi-physical-performance-v1.js. They are deliberately visible and replaceable. They must be calibrated against the complete EP-FSI AFM charts or flight-test data before being treated as aircraft performance.

## Certified maximum operating altitude
- The 737-300/400/500 AFM/FCOM limitations and the 737 series Type Certificate Data Sheet identify 37,000 ft pressure altitude as the maximum operating altitude for the Classic family. The simulator therefore applies 37,000 ft as a separate operating-envelope limit: calculated thrust/drag ROC remains available as a training estimate, but positive altitude change is blocked at the maximum operating altitude. This is distinct from a service-ceiling calculation and does not alter the underlying ROC result.

## Runtime behavior
- A valid pair of engine observations is required for engine-driven acceleration.
- One failed engine contributes zero thrust; no fixed 400 FPM OEI ceiling is used.
- Positive commanded climb is limited by computed excess-power ROC.
- If engine telemetry is absent, IAS is held and positive climb capability is set to zero rather than synthesizing engine thrust.
- Descent commands remain available; flight-path angle contributes gravity to the along-path energy equation.
- Actual gear sensor state and actual TE flap actuator travel are fed into drag.
- Scenario generation increments on every load so analog flight gauges reset to the new scenario sample instead of preserving the previous altitude/needle history.
- IAS pointer scale now supports a 45 kt lower display limit.

## Known remaining validation
The inferred coefficients are not yet calibrated to the complete EP-FSI AFM. The existing mechanical three-column IAS drum is integrated with the 45 kt lower display scale and its carry behavior is covered by deterministic unit tests, but it has not been validated against an approved hardware drawing/AFM gauge specification. The scenario-driven altimeter/VSI/ASI bridge is independent of electrical bus state as expected for pitot-static mechanical indications; other electrical displays and each individual instrument owner still require system-level power-failure verification.
## Additional cockpit integration
- The FLT PHASE initial-state panel accepts a training mass from 30,000 to 75,000 kg; an authoritative valid live mass signal takes precedence, and absence of that signal preserves the selected scenario mass.
- The photo ASI numeric drum and pointer use a 45 kt lower operating scale while a true zero-airspeed state remains zero. For 3-digit IAS drums, lower columns pre-roll but the hundreds column changes only on the exact carry boundary (for example 199→200 kt).
- A new `scenarioGeneration` resets scenario-driven analog altitude/vertical-speed/airspeed history and the display immediately paints the new scenario's initial values on both captain and first-officer sides. This reset is scoped to the connected primary flight instruments; unrelated systems keep their own owners and reset rules.

## Stall-speed output convention
The aerodynamic model computes stall TAS from local density and load factor, then converts the same stall point to EAS and approximate CAS/IAS using compressible pitot impact pressure. `aero.stallKt` aliases `aero.stallIasKt`; altitude therefore raises stall TAS while indicated stall remains near the same equivalent-air-speed value. Instrument/position error and approved AFM corrections are not represented.

When the caller does not supply a live `clMax` from the low-speed envelope, the physical model falls back to the same explicitly non-AFM training flap schedule (1.62 clean through 2.88 at Flaps 40). Live TE-flap position selects the interpolated coefficient; slat credit is retained only when supplied by the live envelope.

## IAS-to-TAS conversion
The model interprets the cockpit IAS input as CAS and solves the subsonic compressible pitot-static relation using local static pressure and temperature to derive Mach and TAS. Dynamic pressure and ram-thrust lapse use this solved Mach/TAS. This remains an ideal pitot/CAS approximation; instrument and position errors are not modeled, and no supersonic pitot branch is claimed.

## Ground roll model
Takeoff ground acceleration now uses the same EP-FSI engine thrust and atmosphere lapse as the airborne model, with inferred flap/gear parasite drag, pitch/flap-dependent lift, wheel normal load and a rolling-resistance coefficient of 0.02. The lift-vs-pitch relation and tyre coefficient are training assumptions; runway slope, runway contamination, brake drag, detailed tire dynamics and a certified takeoff performance chart are not modeled. No valid ECU observation produces no positive acceleration. 

## AFM serial-specific weight limits
The uploaded Boeing 737-300 AFM R32, Section 1, physical PDF page 18, lists serial 29340 through 29342 in the same weight row: maximum taxi 58,286 kg, takeoff 58,059 kg, landing 51,709 kg and zero-fuel 47,627 kg. These limits now constrain EP-FSI scenario mass entry and the physical model; an over-limit value is rejected rather than silently treated as a valid weight. The AFM states that CG may impose lower limits, which require the applicable Weight and Balance Manual and are not calculated here. 

Ground/airborne mass gate: the AFM maximum taxi mass of 58,286 kg is accepted for ground configuration and ground-roll physics; the 58,059 kg maximum takeoff mass is enforced before entering TAKEOFF_ROLL and for airborne performance. Thus a taxi-load scenario above max takeoff may be represented on the ground, but takeoff is blocked until mass is reduced. Landing and zero-fuel limits remain separately reported by `massLimits`; CG restrictions require the exact applicable WBM.

## Rotation and liftoff training logic
The ground model now reports its own stall IAS/EAS/TAS from aircraft mass, density and the flap-dependent CLmax schedule. Training VR is selected as `max(145 kt, 1.10 × computed stall IAS)`; this 1.10 margin is an explicit classroom assumption, not an AFM V-speed. The takeoff roll computes lift from dynamic pressure, actual TE flap and pitch; liftoff is blocked until computed wing lift reaches aircraft weight as well as IAS and pitch conditions being met. The ground-lift/pitch coefficient is still inferred and requires validated AFM/FPPM takeoff data before operational use.

## AFM maximum operating altitude
The uploaded EP-FSI AFM R32, Section 1, page 2A (physical PDF page 21) specifies a maximum operating altitude of 37,000 ft pressure altitude. This value now feeds the model profile and the existing scenario-core climb/altitude limiter; positive vertical speed is stopped at FL370 and the altitude integration is clamped to it. The AFM also requires compliance with the separate Section 4.1 altitude-limit-due-to-buffet and normal-cruise-altitude-due-to-buffet charts. Those weight/Mach/condition-dependent charts have not yet been digitized and independently verified, so the current implementation applies the absolute 37,000-ft limit but does not claim that every lower buffet boundary is represented.

\n## Stall and post-stall force response (engineering refinement)
The first model revision reported stall speed and flap/bank/weight effects but used the demanded 1-g lift coefficient even when it exceeded CLmax. The runtime now caps available lift at the configured CLmax, reports required lift, available lift, lift deficit and the resulting vertical acceleration, and sets achievable positive ROC to zero while stalled. When this physical result is valid, the flight-control plant integrates that lift-deficit acceleration into vertical speed; the former linear sink schedule is retained only for isolated tests without the physical engine model. This closes the gap between a stall cue and a real loss-of-lift response. CLmax remains an explicitly inferred training parameter until the AFM stall charts are digitized and independently reviewed.\n