# ATA 29 — B737 Classic Hydraulic System Rebuild

Status: SOURCE AUDIT / IMPLEMENTATION CONTRACT  
Target: B737-300/-400/-500 training simulator; default EP-FSI (S/N 29340) configuration.  
Use: simulator and instructional training only. This is not an approved aircraft operating, maintenance, dispatch, or engineering document.

## Source hierarchy and applicability

1. Aircraft/operator-specific FCOM and installed configuration.
2. B737 Classic FCOM Chapter 13 (13.10 and 13.20), with Chapter 9 / Chapter 27 / Chapter 32 interfaces.
3. B737 MRG Classic, Section IV.13, printed pages 326–344. Do not mix NG-only details into Classic.
4. Lufthansa LAN B737-300/-400/-500 technical training. Use ATA 29 and the cross-referenced ATA 27/32 descriptions for system interfaces.
5. Any value not explicitly supported by the above must be marked TRAINING_APPROXIMATION or INSTALLATION_UNVERIFIED. Never silently promote an approximation to an aircraft fact.

## Verified baseline facts

### Three systems and reservoirs
- The aircraft has hydraulic Systems A, B and Standby.
- A and B have separate reservoirs in the main wheel-well area; both are pneumatically pressurized.
- The Standby reservoir is connected to System B reservoir for pressurization and servicing. It must not be modelled as an unrelated third independent reservoir.
- Either A or B alone can power all primary flight controls without loss of controllability. Dual loss leads to manual reversion for ailerons/elevators; rudder has standby hydraulic backup.

### Pumps and source routing
- System A: EDP driven by Engine 1 plus AC EMDP powered from Generator Bus 2 / the applicable transfer feed.
- System B: EDP driven by Engine 2 plus AC EMDP powered from Generator Bus 1 / the applicable transfer feed.
- EDP nominal fluid volume is approximately four times the related EMDP (FCOM). A model must distinguish flow capacity from pressure; it must not add pump pressures arithmetically.
- EDP switch OFF isolates pump output from users; the pump continues rotating while its engine runs. Engine fire switch closes the engine pump fluid shutoff and inhibits its LOW PRESSURE light.
- Each pump has its own output pressure switch and check valve. A shared system pressure transmitter reports combined/manifold system pressure.
- Electric pump availability must be tied to the actual Unified AC/DC electrical source and protective logic, not a local shadow boolean alone.
- FCOM caution: at least 760 kg / 1,676 lb / 250 US gal in the related main tank for ground electric-pump operation and adequate heat-exchanger cooling. Fuel endurance takes priority in flight.

### Normal pressure and indications
- Normal system pressure: 3,000 psi (green).
- Maximum pressure: 3,500 psi (red).
- MRG/FCOM before-start check: at least 2,800 psi.
- Individual pump LOW PRESSURE indications derive from each pump output pressure switch, not simply from the system manifold pressure.
- Electric pump OVERHEAT indication is separate from LOW PRESSURE. MRG distinguishes case-drain overheat sensing and pump built-in thermal protection; installation-specific cut-outs must be verified.
- System quantity display and refill limits are variant/configuration dependent. For FSA/FSE/FSG/FSI/FSK/FSL/FSQ/FST/FSU/FSV, MRG/FCOM show System A EDP-line leak standpipe at about 22%; System B EDP-line leak standpipe about 40%. FSB/FSF differ (A about 25%, B about 50%). Preserve the selected airframe effectivity; do not hardcode one value across every Classic.

### Hydraulic users (FCOM 13.20.2; LAN system overview)
System A:
- Ailerons, rudder, elevator/elevator feel, one flight spoiler per wing, ground spoilers, alternate brakes, No.1 thrust reverser, Autopilot A, normal nosewheel steering, landing gear, PTU motor, LGTU source/related landing-gear circuit as installed.

System B:
- Ailerons, rudder, elevator/elevator feel, one flight spoiler per wing, leading-edge flaps/slats, autoslats, normal brakes, No.2 thrust reverser, Autopilot B, alternate nosewheel steering, LGTU alternate source, yaw damper, trailing-edge flaps.

Standby:
- Thrust reversers, rudder standby PCU, leading-edge flaps/slats extension only. It is not a general replacement for all A/B consumers.

### Flight-control isolation and standby rudder
- Separate FLT CONTROL A and B switches control electrically operated shutoff valves. OFF isolates the respective system from ailerons, elevators and rudder. STBY RUD activates the standby pump and opens the standby rudder shutoff valve while isolating the related primary source, so no more than two hydraulic systems power the rudder simultaneously.
- Standby LOW QUANTITY is always armed. Standby LOW PRESSURE is armed only when standby pump operation is commanded/automatically activated. STBY RUD ON indicates commanded standby rudder pressure.
- Automatic standby logic is conditional, not simply “either A or B below a generic threshold”: FCOM states loss of A or B (or rudder pressure reducer failure low), flaps extended, airborne or wheel speed >60 kt, and at least one FLT CONTROL switch ON; FFM trip is an additional trigger. LAN describes the standby actuator/valve and the same wheel-speed/flap interlocks. Exact sensor/relay effectivity must be checked against the selected installation.

### PTU
- PTU is a hydraulic motor and pump on a common shaft: System A pressure drives the motor; the pump draws System B reservoir fluid and supplies alternate pressure to LE flaps/slats/autoslats. There is no cross-transfer of A fluid into B.
- FCOM: airborne, System B EDP output pressure below limits, and flaps less than 15 but not UP.
- MRG gives the EDP B output threshold as <2,350 psi and includes TE flap extended 1 through 10 and ALTERNATE FLAPS control switch NOT DOWN in the activation logic.
- LAN describes autoslat/LE operation with nose gear off ground and TE flap positions 1, 2 or 5. Treat exact trigger logic as source/effectivity-controlled and reconcile FCOM/MRG/LAN before coding a single combined rule.

### Landing Gear Transfer Unit (LGTU)
- System B supplies the alternate pressure to the landing gear transfer valve when the proper automatic conditions are met.
- FCOM: airborne, Engine 1 RPM below limit, gear lever UP, and either main gear not up-and-locked.
- MRG Classic: Engine 1 N2 <56% (CL), air/ground FLT, gear lever UP or OFF, and one or both MLG not up/locked. LGTU also has a ground alternate nosewheel-steering function when System A is lost and the alternate nosewheel steering switch is selected ALT, with System B quantity >=21% (as installed).
- LGTU is not a general-purpose “loss of System A” gear-retraction backup. With System A lost due to a hydraulic leak and Engine 1 N2 above the threshold, it does not automatically retract the gear. Do not implement an unconditional A-to-B gear transfer.
- MRG states approximately 10% / 0.6 US gal of System B quantity is consumed during gear retraction, with no return line to System B; extension returns fluid to System A. Model this as a one-way transfer volume only where the aircraft effectivity confirms the feature.

### Brake accumulator / brake source
- Normal brakes are System B; alternate brakes are System A. MRG IV.14 says alternate braking when B pressure falls below 1,500 psi.
- LAN ATA 32: accumulator stores energy, dampens pressure fluctuations and provides instantaneous flow; 200 in³ (3,280 cm³) oil capacity and nominal 1,000 psi nitrogen charge at 25°C. Two check valves allow B fluid into the accumulator and prevent reverse flow. Indicator senses pneumatic-side pressure and should indicate System B pressure when B is pressurized.
- Existing six-application linear pressure-decrement is only a training approximation unless independently validated against the applicable MRG/FCOM/operator configuration. Do not represent it as a LAN/FCOM exact accumulator performance curve.

## Confirmed defects / rebuild targets in current implementation

The current `engine/systems/hydraulic-test-lab-core-v1.js` and `panel-mosaic-lab/cockpit/hydraulic-live-lab-v1.js` already provide a useful isolated OH17 training lab, 4 pump objects, a/b/stby pressure and quantity, gauge overlays, brake pressure, 60+ injected faults, and CI/browser tests. They are not yet a full source-faithful hydraulic plant.

1. Standby quantity is an independent 100% tank; replace with a shared B-reservoir pressurization/servicing relationship and a distinct standby usable-fluid inventory/standpipe model.
2. Pump output is fixed at 3,000 psi and system pressure is the max of pump output values. Add load/flow demand, pump displacement/capacity (EDP vs EMDP), check-valve isolation, pressure regulation/relief and common manifold dynamics. Keep measured output separate from commanded state.
3. EDP/EMDP failure, overheat, sensor, bus, reservoir, line and component failures need separate failure locations and effects. A pump LOW PRESS light is not equivalent to system LOW PRESS.
4. PTU logic is currently over-simplified (generic flap range and a generic EDP-B pressure threshold); implement the source-specific trigger gates, separate A motor energy from B hydraulic fluid, and model PTU failure/leak/flow limitation.
5. LGTU logic is currently over-simplified (Engine 1 boolean, gear selected and gear not locked). Add N2 threshold/effectivity, air/ground, UP/OFF lever state, MLG uplock states, transfer valve position, B fluid draw, no B return path, and the ground alternate nosewheel-steering condition.
6. Standby automatic activation is currently an oversimplified boolean expression. Implement the FCOM/LAN flap, air/ground/wheel-speed, flight-control switch, FFM and low-pressure conditions, with manual STBY RUD and ALTERNATE FLAPS ARM/DOWN paths separated.
7. Consumer capabilities currently use coarse pressure thresholds. Tie each consumer to its real pressure path, isolation/shuttle/check valve and failure state. Primary controls, brakes, landing gear, TE/LE flaps, nosewheel steering, reversers, yaw damper and autopilots must fail independently according to their source.
8. Brake accumulator model and gauge must use pneumatic-side pressure with the B charge/check-valve logic; pressure indication should follow B while B is pressurized, and remain trapped after loss until brake demand/leak.
9. UI currently opens a dedicated OH17 modal, mirrors four OH17 pump switches and draws A/B/Brake gauges. Rebuild as a full live system schematic plus real overhead/flight-control control integration, source-labeled gauges, reservoir quantity, pump state/flow, valves, PTU, LGTU, standby consumers, brake/accumulator, warnings, and event timeline.
10. Failure lab needs deterministic single-fault and compound-fault scenarios, component-specific leak location, gradual/rapid leak, sensor-vs-physical faults, electrical feed/CB/relay failures, stuck valves, pump wear/overheat, PTU/LGTU/standby failures, downstream consumer leaks and warning-circuit faults. Every fault needs trigger conditions, cascade effects, indications, recovery/reset behavior and source citation.
11. All new visible cockpit/test-lab text must remain English. Preserve the frozen overhead mosaic, Owner18 guarded switches, locked IRS components, and original source images. Do not edit frozen files or assets; add isolated overlays and wiring only.

## Required test matrix before release
- Cold & dark; preflight; engine 1 only; engine 2 only; electric pumps only; each pump individually failed; each AC source lost; both AC sources lost; each EDP fire-shutoff; each reservoir air loss.
- Each system leak location: EDP branch/EMDP branch/common manifold/user branch/reservoir; validate effectivity-specific standpipe residual quantity and pressure.
- Pump low output, overheat, thermal cutout, CB/relay/switch stuck, pressure switch failure, quantity transmitter failure, system pressure transmitter failure.
- Flight-control A/B OFF and STBY RUD; automatic standby at flap/air-ground/wheel-speed/FFM boundaries; alternate flaps ARM and DOWN.
- PTU every interlock individually and combined; ensure A fluid does not enter B, PTU B volume is supplied from B reservoir.
- LGTU every interlock, N2 threshold boundary, lever UP/OFF, MLG uplock, transfer valve spring-return/failure, B quantity draw and ground alternate steering.
- Brakes: normal B, alternate A below 1,500 psi, accumulator-only after both sources lost, charge/check valves, pressure transmitter, trapped pressure and repeated brake applications.
- Each consumer independently: aileron/elevator/rudder/spoilers, nosewheel steering, landing gear, TE/LE flaps/slats/autoslats, yaw damper, both autopilots, both reversers, normal/alternate brakes.
- Validate instrument source and annunciation logic, Master Caution/RECALL, FO six-pack, pump LOW PRESS and OVERHEAT lights independently.
- Verify every existing frozen-file SHA/integrity gate; no mosaic/guard/IRS visual or behavior changes.
- Browser QA on desktop and iPad; no regression to cockpit FPS, private-room sync or other systems.

## Source traceability references

- FCOM D6-27370-300/400/500-SHI: 13.10.1–13.10.4; 13.20.1–13.20.7; cross references 9.10/9.20, 27 and 32.
- MRG Classic Section IV.13: printed pp.326–344; especially p.326 system/reservoir quantity chart, pp.327–329 PTU/LGTU, pp.331–335 pump/quantity/indication faults, pp.336–343 loss of A/B and manual reversion, p.344 standby low pressure.
- Lufthansa LAN B737-300/-400/-500: ATA 29 hydraulic system description (LAN searchable text around printed pp.6–7); ATA 27-00 flight-control low-pressure indication, ATA 27-20 rudder/standby rudder, ATA 27-80 LE devices/autoslats; ATA 32-30 landing-gear transfer valve; ATA 32-40 brake accumulator (printed pp.135–137).

## Open installation-specific items
- EP-FSI serial-number-specific WDM, actual CB/relay/connector pinout, exact EDP/EMDP and sensor part numbers, optional equipment, and modification status are not proven by generic LAN training or generic MRG. Keep them marked INSTALLATION_UNVERIFIED until matched to the aircraft records.
- Reconcile Classic airframe effectivity (FSI etc.) and actual EIS/Non-EIS configuration before final gauge/quantity thresholds.
- Any hydraulic flow coefficients, transient time constants, leakage rates and pressure-flow curves absent from the source documents remain TRAINING_APPROXIMATION and must be configurable, not presented as certified values.
