# POS SHIFT training implementation

Reference: Boeing 737 Classic FCOM D6-27370-400E-TBCE
§11.42.33–37 (PDF pages 1319–1323); Sepehran Classic source ledger
§11.42.47–58 (viewer pages 1721–1732). This implementation uses the
documented conventional two-IRS/RADIO layout matching the trainer's
existing arrangement. GPS and dual-FMC arrangements require separate
verified software/hardware effectivity and are not implied.

- In-flight only. A legitimate FMC reference and fresh NAV-ready IRS
  or computed full radio fix are required. Tune/identifier reception and
  localizer cross-course alone do not qualify. Magnetic offset uses the
  actual IRS reference or qualified WMM2025; a reported TRUE reference
  is not corrected with magnetic variation. Represents the position as
  bearing and distance from the active FMC reference.
- Source LSK freezes the measured snapshot, highlights the line and
  arms the existing EXEC lamp. CANCEL does not change the FMC position.
  If source validity, flight or navigation context changes, EXEC does
  not publish the stale shift. Independent pending route modifications
  are not executed as a side effect of a position shift.
- EXEC changes the FMC estimate through a spherical displacement;
  its continuous source retains actual motion. It never writes raw
  IRS, GPS, or pilot/aircraft physics. An applied correction is used only
  while its original reference is qualified; ground cleanup and
  flight/route changes invalidate it. POS REF uses the same central
  reference. UPDATE COMPLETE is shown only once the connected projection
  has recognized the committed update.
- The available source manual labels absent/invalid position data as
  blank. No additional unverified scratchpad text is invented.
