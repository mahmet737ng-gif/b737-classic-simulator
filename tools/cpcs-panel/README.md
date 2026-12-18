# OH22 CPCS database panel
CPCS-only visual and input registration. DCPCS, the frozen OH22 source artwork, the separate OH19 gauges, the pressure plant and the controller/failure laws are unchanged.

- The seven faces are isolated raster samples from the Technical Database's `B737_Concentric_Dual_Knob_Engine_v1.zip`, overhead visual master `demo/source/IMG_4525.PNG` (SHA-256 `4433b15b604357d53c860b71405657df22400f1a8d5af0082f9175f5d7e323c0`). The ZIP's mechanic catalog is not treated as a specification for CPCS.
- The grouped counters, LAND ALT/CAB ALT inner 10-ft and outer 1,000-ft control increments, and placard entries follow Sepehran Boeing 737 Classic FCOM D6-27370-300/400/500-SHI, 2.10.11–13, May 19, 2022. The FLT ALT trainer's pre-existing 500-ft increment is retained; the FCOM describes its push/rotate control, not that step size.
- Fine: inner knob or arrow keys. Coarse: outer ring or Alt+arrow keys. Existing aircraft settings are displayed rather than replaced by guessed flight values. The placard's printed schedule (including both 5.0 entries) is presented independently of the simulated pressure model.
