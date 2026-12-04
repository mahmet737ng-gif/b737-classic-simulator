# ATA 29 — Educational Hydraulic Curves v1

Status: IMPLEMENTED IN TRAINING CORE / NOT AN APPROVED AIRCRAFT PERFORMANCE MAP  
Applies to: B737-300/-400/-500 educational simulator baseline. Variant and installed-pump effectivity must be confirmed before treating any source anchor as applicable to a particular tail.

## 1. Source-backed anchor data

The B737 Cockpit Companion OCR, PDF page 90, presents paired Classic/NG pump data under the heading "(3-4-5/NG)":
- EDP: approximately 22 / 36 US gpm at 3,000 psi.
- EMDP: approximately 6 / 5.7 US gpm at 2,700 psi.
- Standby hydraulic pump: approximately 3 / 3.7 US gpm at 2,700 psi.

For the Classic training baseline, this model uses the first number in each paired value: 22, 6 and 3 US gpm. This interpretation is explicitly tied to the source heading and should be checked against the selected aircraft/operator pump installation. The values are approximate source points, not a complete pump map.

Lufthansa LAN Technical Training, ATA 32-40, page 136:
- Accumulator oil-side capacity: 200 in³ (3,280 cm³).
- Nominal nitrogen precharge: 1,000 psi at 25°C.
- Two one-way check valves admit System B fluid and prevent reverse flow.
- The transmitter senses pressure on the pneumatic side; with System B pressurized, the indicator should show System B pressure.

B737 Classic MRG IV.13 gives EMDP case-drain overheat at >104°C / 220°F and built-in sensor >113°C / 235°F for the cited installation, with other pump installations/effectivities differing. These are threshold references, not thermal time-history curves.

## 2. Curves implemented in the core

### 2.1 Ideal pump flow versus normalized drive speed

The simulator uses a linear ideal-displacement curve:

| Normalized drive | EDP flow | EMDP flow | Standby flow |
|---:|---:|---:|---:|
| 0% | 0 gpm | 0 gpm | 0 gpm |
| 25% | 5.5 gpm | 1.5 gpm | 0.75 gpm |
| 50% | 11 gpm | 3 gpm | 1.5 gpm |
| 75% | 16.5 gpm | 4.5 gpm | 2.25 gpm |
| 100% | 22 gpm | 6 gpm | 3 gpm |

Interpretation:
- EDP flow scales with normalized engine/pump drive speed in this idealized training curve.
- EMDP and standby flow scale with normalized energized output in the training model.
- The current aircraft environment exposes engine-running booleans, not actual N2; consequently the EDP currently uses 100% normalized speed when running. The table supports later N2 integration.
- This is not a measured pump displacement map. Actual output varies with installed pump, speed, pressure, fluid temperature, viscosity, wear and inlet conditions.

### 2.2 Hydraulic power reference curve

Hydraulic horsepower is calculated from the source-backed rated point using:

`HP = (Flow [US gpm] × Pressure [psi]) / 1714`

| Pump | Flow anchor | Pressure anchor | Ideal hydraulic power |
|---|---:|---:|---:|
| EDP | 22 gpm | 3,000 psi | 38.51 hp |
| EMDP | 6 gpm | 2,700 psi | 9.45 hp |
| Standby | 3 gpm | 2,700 psi | 4.73 hp |

This is hydraulic output power only. It is not shaft horsepower or electrical input power; pump/motor efficiency is not supplied by the cited sources and is intentionally not fabricated.

### 2.3 System pressure reference bands

These are reference bands, not a fabricated pressure-versus-flow curve:

| Pressure | Use in trainer |
|---:|---|
| 0–2,199 psi | Below the current trainer's caution band |
| 2,200–2,799 psi | Degraded / below preflight check reference |
| 2,800–2,999 psi | Meets the cited before-start minimum, below nominal |
| 3,000 psi | Nominal system pressure |
| 3,001–3,500 psi | High-side indication range |
| Above 3,500 psi | Model limit / relief-protection boundary |

The 2,200 psi caution boundary is an existing trainer threshold, not claimed as a Boeing limitation. The 2,800 psi before-start check, 3,000 psi nominal and 3,500 psi maximum are source references already recorded in the source contract. Do not equate pump rated pressure with a fixed maximum system pressure; the model keeps pump rated points separate from the common manifold pressure.

### 2.4 Brake accumulator pressure-volume curve

The curve uses isothermal Boyle-law interpolation with absolute pressure:

`P_abs × V_gas = constant`

Inputs:
- Nominal nitrogen precharge = 1,000 psig at 25°C.
- Gas volume at precharge = 200 in³.
- Atmospheric reference = 14.7 psi.
- Oil volume = 200 in³ − gas volume.

Representative theoretical points:

| Accumulator pressure | Approx. oil volume | Approx. gas volume |
|---:|---:|---:|
| 1,000 psig | 0.0 in³ | 200.0 in³ |
| 1,500 psig | 66.0 in³ | 134.0 in³ |
| 2,000 psig | 99.0 in³ | 101.0 in³ |
| 2,500 psig | 119.0 in³ | 81.0 in³ |
| 2,700 psig | 125.0 in³ | 75.0 in³ |
| 3,000 psig | 132.7 in³ | 67.3 in³ |
| 3,500 psig | 142.2 in³ | 57.8 in³ |

These are theoretical gas-compression samples, not a measured accumulator calibration curve. Temperature change, gas behavior, precharge tolerance, piston friction and installation tolerances are not modelled. The pressure transmitter's sensing side is represented separately from a hydraulic line-pressure gauge.

### 2.5 Leakage training profiles

Existing simulator leakage values are exposed as explicit training controls:

| Profile | Quantity loss |
|---|---:|
| SEALED | 0 %/s |
| TRACE | 0.09 %/s |
| SLOW | 0.9 %/s |
| RAPID | 5.0 %/s |

These values are intentionally labelled TRAINING APPROXIMATION. They are scenario time constants/severity settings, not measured aircraft leakage rates. Future failure scenarios should select a leak profile and a physical leak location; they must not present these rates as FCOM/MRG/LAN data.

## 3. Core API

Implemented in `engine/systems/hydraulic-test-lab-core-v1.js`:
- `CURVES`: source anchors, pressure bands, normalized pump-drive samples, leakage profiles and model caveats.
- `pumpFlowGpm(kind, speedFraction)`: returns ideal training flow for EDP / EMDP / STANDBY.
- `hydraulicPowerHp(flowGpm, pressurePsi)`: ideal hydraulic horsepower.
- `accumulatorAtPressure(gaugePsi)`: returns gas volume, oil volume and capacity percentage.
- `accumulatorAtOilVolume(oilIn3)`: inverse accumulator curve.
- `ACCUMULATOR_CURVE`: frozen sample array for plotting.

Each evaluated pump now exposes `ratedFlowGpm`, `flowGpm`, `ratedPressurePsi` and `hydraulicPowerHp`. These telemetry values are distinct from the system manifold pressure gauge.

## 4. Explicit non-goals / data gaps

Do not invent or label the following as source-derived:
- EDP/EMDP efficiency maps or shaft/electrical input power.
- Full pump pressure-flow performance maps or relief-valve dynamics.
- Engine N2-to-EDP flow calibration.
- Hydraulic consumer demand curves for gear, flaps, spoilers, steering or flight controls.
- Leak rates by line/component diameter.
- Accumulator thermal transients, friction, hysteresis or manufacturer tolerance bands.
- Reservoir volume in gallons unless the selected aircraft servicing data is available.

Until aircraft-specific source data is supplied, these remain configurable educational approximations and should be visually distinguished from source-backed anchor points.

## 5. Verification

Automated tests are added in `tests/hydraulic-training-curves-v1.test.cjs` for:
- Pump rated flow and linear normalized-drive samples.
- Hydraulic horsepower arithmetic.
- Accumulator forward and inverse Boyle-law curves.
- Pump telemetry separation from manifold pressure.
- Explicit source labels and training-only caveats.
