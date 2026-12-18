# CDU PROGRESS (classic Unified simulator)
Source effectivity: D6-27370-300/400/500-SHI, 11.41.17–29, the three-page CDU. The four-page FMC option is not emulated by this owner.
- 1/3 retains independent FROM/ALT/ATA/FUEL and active/next/destination/DTG/ETA/FUEL positions, along with phase-specific altitude point, total fuel, verified IRS reference, and manually tuned navaid identifiers. No radio position-updating mode is indicated because this trainer does not compute a radio fix. The guarded MOD forecast is separately keyed to the exact route draft and is never used by guidance.
- 2/3 accepts WPT/RTA via MOD/EXEC and uses the simulator's existing trajectory and PERF limits for advisory time windows. At this release the commanded RTA speed is implemented for qualified constant-altitude cruise only; climb, descent and holds are not given a fabricated commanded RTA speed. Unqualified forecast values remain blank.
- 3/3 shows qualified wind components, cross track, SAT/ISA deviation, descent-path deviation and TAS. Unknown ADC or route state is not rendered as a zero.
All trajectory/RTA data are for training, not operational flight.
