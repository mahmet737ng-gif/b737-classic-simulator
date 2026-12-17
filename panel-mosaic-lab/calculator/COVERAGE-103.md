# In-flight QRH coverage, Calculator release 103

Simulator only. No aircraft-specific value is borrowed across engine ratings or
winglet variants. Original pagination refers to FLYSEPEHRAN QRH Rev.06.

| Component | Availability |
|---|---|
| Gear-down enroute fuel and time; OEI diversion fuel and time | Chained calculations across all seven variants. Adds 21 missing tables from PDF 452/458, 682/688, and 740/746; preserves existing variant tables. At zero wind the air distance equals the ground distance. If the checkpoint weight or reference fuel falls outside the printed adjustment grid, output is reference fuel and time only, not adjusted fuel. Gear-down descent is separate, not added a second time. |
| Gear-down cruise control / holding; OEI LRC cruise control / holding | Available for all seven variants, within printed ranges. Adds 16 tables. Two unreadable/absent outputs are withheld: PDF 629 (60 t, 15,000 ft, KIAS clipped) and PDF 687 (52 t, 27,000 ft, N1 blank). New gear tables don't interpolate weight across discrete speed schedules. |
| Unreliable airspeed / turbulent penetration | Adds 44 tables for three -300 configurations, covering published climb, cruise, descent, holding and approach; go-around where printed for those configurations. No UAS go-around table at PDF 425 or 599 for the two 737-300 20K variants. |
| Recommended Maneuvering Speed | Weight band, flap and RSEP selection for six variants, with VREF where referenced. No dedicated table for 737-300W/20K in PDF 422–428; no substitute. |
| PMC OFF | Published weight, speed and obstacle **corrections**, with matching exact chart boxes. Printed blanks remain withheld. These are not absolute takeoff limits or V-speeds. |

Known earlier holes remain: marked anomalies in MCT Initial and MCT Engine Out;
some unavailable PMC OFF speed corrections; blank LRC altitude capability
at 64 t and ISA +20°C on PDF 450 and 626. Published correction and status
tables are not an end-to-end certified performance model. Final V1, full
takeoff speeds, and absolute runway and obstacle limits still require a
matching AFM/runway analysis source for the intended configuration.
