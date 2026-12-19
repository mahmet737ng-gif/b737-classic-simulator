# IRS Transfer Switch (B737 Classic, simulator)

Reference: Boeing 737 Classic FCOM **D6-27370-400E-TBCE** §10.40.12, §11.10.11,
§11.20.2–5 and the §4.20 A/P disconnect list. PDF pages [1144](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1144),
[1163](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1163)
and [1175](https://boredaviator.com/wp-content/uploads/2025/03/B737-300-FCOM-.pdf#page=1175).
These are the Classic provisions, not a 737NG/MAX equipment assumption.

| IRS transfer detent | SG1, Captain RDMI/VSI | SG2, F/O RDMI/VSI | FCC A pitch / roll | FCC B pitch / roll |
|---|---|---|---|---|
| NORMAL | L | R | L / R | R / L |
| BOTH ON L | L | L | L / L | L / L |
| BOTH ON R | R | R | R / R | R / R |

- The EFI selector remains a separate **SG video** choice. EFI movement (not
  IRS detent movement) triggers the FCOM-listed selector A/P disengagement.
  Real IRS faults and qualifying sensor losses remain subject to the existing protection.
- RDMIs and VSIs are on the direct IRS feeds, upstream of EFI video selection.
  Neither selector turns an invalid IRS sample into a valid attitude/heading/vertical-
  velocity observation, re-aligns an IRU, or changes the ISDU system selector.
- Neither switch changes VHF/ADC selection by virtue of the IRS relay alone, and
  the switch does not forcibly assign the FMC's independent navigation solution.
  FCOM's ANS discussion separately notes that this switch cannot replace a failed
  IRS ANCDU navigation input.
- The weather-radar inertial source is made available in routing diagnostics; there
  is no verified live radar receiver to attach in this build. A/T uses an available
  qualified IRS V/S for training feed-forward, keeping its independent ADC speed input.
- Both pilots' amber **INSTR SWITCH** logic is asserted when either the IRS or
  EFI selector is off NORMAL. The API reports this condition, not a claim that a
  photographed lens lights. There is no verified Main Panel lens mount for it;
  no aperture or texture has been fabricated.

Source routing and tests are additive. No overhead geometry, frozen selector,
asset, or registered physical socket is changed.
