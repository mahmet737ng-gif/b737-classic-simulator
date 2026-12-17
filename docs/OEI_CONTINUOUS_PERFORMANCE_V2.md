# OEI continuous performance surface V2 — simulation only
The original QRH calculator remains unchanged. The public runtime builds its data index from the same existing QRH Rev06 compressed tables, with a separate derived model and no replacement of printed values.

## References and model policy
- QRH: each of the seven variant-specific driftdown (start/level-off weight, KIAS, 100 fpm residual altitude), initial MCT and MCT OEI, LRC capability/anti-ice penalty, LRC N1/speed/fuel and drift range/diversion tables. Actual source PDF page IDs are emitted in each point. ISA +10 and below is a printed bin.
- FCOM Ch11.31.47–49, 11.42.38–39: advisory ENG OUT workflow, selected left/right side, no automatic throttle/altitude/EXEC change for the selected arrangement.
- AFM D6-8730 Section 4.11 (AFM R32 PDF 347–349 and 662–663 text index): separate net gradient charts and bleed conditions. Their graphical numeric curves are not yet independently digitized; this simulator model is not a net obstacle clearance path.
- FPPM 737-400 22K PDF 81: profile methodology only; no 400 numerical performance copied to 300/500.
- Existing simulator drag polar and ISA atmosphere, density/ram lapse and N1 power response; lower-altitude equilibrium cross-check from same variant LRC tables. Coefficients and out-of-support extensions are explicitly derived, not OEM flight test data.

## Runtime
The same point function feeds Flight Physics via actual engine N1, mass, altitude, IAS, flaps, gear, bank and observed pack/anti-ice configuration, and the FMC's drift profile prediction. Signed excess power is available for the existing LVL CHG FCC speed-pitch controller. It does not force the aircraft to descend or select controls. The 100 fpm point uses the weight at level-off rather than treating initial weight as the level-off weight. Profile integration accounts for time, air/ground distance and estimated fuel burn; it stops at planned level-off or constant-speed equilibrium. Exact QRH trip chart results are still separate and authoritative within the simulator's source-based lookup. No APU/engine fuel is debited a second time from the physical ECU. Missing configuration uses explicit model defaults; nearest valid same-variant cells are used for unsupported portions and labeled derived. No model or QRH output for 737-400 in this module.
