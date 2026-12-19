# Unified FMC: SHI FCOM 11.32 integration

Reference: user-provided SHI 737 Classic section 11.32, printed 11.32.1–8.
For exact revision and folio provenance see the [source ledger](CDU_FMC_DATABASES_THRUST_FUEL_FAILURES_2013_2023_FA.md). The runtime is for training, not flight. This is coverage of implemented behavior, not a copy of the manual or an equipment declaration for EP-FSI.

| Source | Runtime behavior | Effectivity / remaining limit |
|---|---|---|
| 11.32.1–2, performance and permanent database | Database-driven speed, ceiling and performance lookups; optional performance prediction correction by model/rating in Settings. Active AIRAC lookup remains source-backed. | Corrections configure the training prediction model; they do not amend printed source tables, OEI charts or N1 limits. A second verified executable dataset is not shipped. Dates and reference data cannot activate an absent bank. |
| 11.32.1–2, temporary and supplemental | Shared CAPT/FO entries, reserved and shared storage, crew navigation lookup, effective date/erase and flight-completion purge. | No substitutions for missing permanent airways, procedures, frequencies or invented charts. |
| 11.32.2–4, N1 | Source-qualified references, auto selection using FMC cruise phase and manual climb reference selection. | Missing native CRZ N1 is unavailable, not guessed. Exact takeoff page-2 installation, reduction height defaults, automatic option mapping and alternate company configurations need applicable sources. |
| 11.32.4–5, fuel | Verified summed fuel and detection of a persistent in-flight discrepancy, separate from reserve and insufficient-fuel predictions. | Unit/firmware-specific invalid-input fallbacks remain unselected without approved effectivity. |
| 11.32.5–7, loss of power and hardware | Verified loss removes authority; short interruption retains entries; qualified ground/air long interruption has different recovery. Air rejoin requires deliberate verified route action. | Single/shared training computer; does not claim independent dual-unit switchover, resynchronization or optional MCDU fallback. |
| 11.32.8, software | Explicit instructor firmware selection exercises legacy reset tracking or later exception branches: active-plan degradation, MOD/inactive isolation, actual cost-index and EXEC recovery. | No firmware presumed installed; these are instructor scenarios. |

Do not claim behavior for a hardware/firmware/airline option simply because it appears in the source ledger.
