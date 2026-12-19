# Classic FCOM §11.32 fuel runtime coverage

Sources: the supplied Sepehran 737 Classic FCOM D6-27370-300/400/500-SHI,
11.32.4–5 (PDF viewer 1545–46); cross-check the Boeing Classic FCOM
D6-27370-400E-TBCE 11.32.3–4. This is training logic, not an approved dispatch
or flight calculation. Source texts and screenshots are not redistributed.

- FUEL QTY comes from the existing ATA 28 quantity owner. A non-finite,
  negative, stale, invalid, or explicitly marked non-summation fallback is
  not a valid projected quantity. Existing qualified PERF INIT and PROG
  consumers remain owners; entered fuel and measured fuel are distinct.
- The existing destination forecast rules independently check strict
  less-than 900 kg and strict less-than entered reserves; no change to these.
- The new kg monitor detects a greater-than-675 kg drop between established
  airborne samples and confirms after 120 seconds if not recovered; resets
  before confirmation on invalid source or a reinitialized session. Once
  confirmed, the advisory is latched for the flight or FMC shutdown. The
  simulator uses its own elapsed flight time to respect pause/time scaling.
  Ground refuel/defuel and changes accumulated gradually over the flight
  do not generate this advisory.
- The exact FCOM advisory is shared by CAPT and FO even without an active
  route. Existing CDU scratchpad entry and clear handling are preserved.
  This warning does not automatically replace fuel or weight with a guess.
- The pre-U7.5 invalid-quantity/blank and no-VNAV effectivity and alternate
  invalid-flow/last-valid estimate rules require a verified FMC version and
  explicit quantity/flow failure evidence. Neither software option is
  inferred per register; there is no universal new inhibit or fallback.
- The simulator remains configured in kg. The source's pounds thresholds
  are not activated where the CDU has no verified pounds unit selection.
- Normal route fuel predictions do not provide a qualified prolonged
  gear-down/flaps-out prediction. Use separate source-qualified corrections.
