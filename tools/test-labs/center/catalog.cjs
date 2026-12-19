'use strict';
// Names indicate what a pilot can exercise. Boilerplate/authoring and tools
// requiring a running cockpit stay out of the standalone list.
// Sepehran Airlines 737 Classic FCOM, Vol. 2, printed 0.TOC.1–2.
const groups=Object.freeze({
 '01':'Airplane General, Emergency Equipment, Doors, Windows',
 '02':'Air Systems',
 '03':'Anti-Ice, Rain',
 '04':'Automatic Flight',
 '05':'Communications',
 '06':'Electrical',
 '07':'Engines, APU',
 '08':'Fire Protection',
 '09':'Flight Controls',
 '10':'Flight Instruments, Displays',
 '11':'Flight Management, Navigation',
 '12':'Fuel',
 '13':'Hydraulics',
 '14':'Landing Gear',
 '15':'Warning Systems'
});
const row=(group,title,detail,alias='')=>({group,title,detail,alias});
const details=Object.freeze({
 '../../interactive-panel-test/':row('01','Cockpit Controls Bench','Exercise individual valves and switches in an interactive bench.'),
 '../../trainer-lab/':row('01','Cockpit Procedure Trainer','Open the separate cockpit practice environment.'),
 '../lights-test/':row('01','Annunciator & Lighting Lab','Exercise lighting and annunciator indications.','lamps master caution'),
 '../../pneumatics-lab/':row('02','Pneumatics & Bleed Air Lab','Change bleed sources and observe pneumatic indications.','pack duct'),
 '../../cpcs-lab/':row('02','CPCS Cabin Pressurization Lab','Exercise the CPCS controls and cabin response.','cabin pressure'),
 '../../dcpcs-lab/':row('02','DCPCS Cabin Pressurization Lab','Exercise the digital pressurization controller.','cabin pressure'),
 '../mcp-panel/':row('04','MCP Controls Lab','Practice the Mode Control Panel selectors and buttons.','autopilot'),
 './speed-limit-ch4-lab.html':row('04','AFDS & Speed Limits Lab','Exercise AFDS speed-limit cases and their indications.','mcp automation'),
 '../../bus-consumer-test-lab/v3.html':row('06','Electrical Bus Consumers Lab','Explore how electrical buses feed their loads.','ata 24'),
 '../../electrical-lab/':row('06','Electrical Supply Lab','Operate electrical sources and observe bus switching.'),
 '../../electrical-load-lab/':row('06','Electrical Load Lab','Explore electrical consumption and load behavior.'),
 '../../acdc-metering-lab/':{...row('06','AC/DC Metering Bench','Use the source selectors and electrical meters; photo geometry is provisional.'),destination:'../../acdc-metering-lab/photo-stage.html?v=OH10-PHOTO-STAGE-CLEAN-0009'},
 '../../cb-panel-lab/':row('06','Circuit Breaker Lab','Operate the circuit breaker panel.','cb'),
 '../../isn-electrical-pack-lab/':row('06','Electrical System Integration Lab','Exercise generation, distribution and related indication.','isn pack'),
 '../apu-test-lab/':row('07','APU Operation Lab','Practice APU controls and monitor its indications.'),
 '../engine-test-lab/':row('07','Engine Operation Lab','Operate the engine controls and read the instruments.'),
 '../../isn-ecu-start-lab/':row('07','Engine ECU Start Lab','Exercise ECU start logic and its indications.'),
 '../../isn-start-sequence-lab/':row('07','Engine Start Sequence Lab','Follow the engine startup sequence and state changes.'),
 './n1-egt-precision-lab.html':row('07','N1 & EGT Indication Bench','Compare the instrument artwork and displayed values.'),
 '../../fire-protection-lab/':row('08','Fire Detection & Protection Lab','Exercise fire protection and warning scenarios.'),
 '../../fire-handle-lab/':row('08','Fire Handle Lab','Practice handle operation and resulting indications.'),
 '../le-devices/':row('09','Leading Edge Devices Lab','Exercise leading edge flap and slat indications.','flaps'),
 './instrument-lab/':row('10','Cockpit Instrument Photo Bench','Inspect instrument faces and exercise the displayed indications.','photo gauges'),
 '../../eadi-attitude-lab/':row('10','EADI Attitude Lab','Exercise attitude display inputs and indications.'),
 '../../efis-display-lab/':row('10','EFIS Display Lab','Explore the EFIS display modes and symbology.','ehsi radar'),
 './speed-tape-lab.html':row('10','Airspeed Tape Lab','Exercise speed-tape indications.','speed bug'),
 './clock-test-lab-v3.html':row('10','Cockpit Clock Lab','Operate the cockpit clock controls.','utc gmt chronograph'),
 '../../cdu-standalone-v6/':row('11','CDU Standalone Trainer','Practice CDU entry and use the EHSI and EFIS control panel.','fmc flight plan rte'),
 '../irs-test-lab/':row('11','IRS Alignment Lab','Operate the IRS controls and observe alignment indications.','inertial position'),
 './tcas-lab/':row('15','TCAS Scenario Lab','Load a simulated traffic and advisory scenario.','traffic ra ta'),
 '../../stall-warning-lab/':row('15','Stall Warning Lab','Run stall warning and stick-shaker scenarios.'),
 '../../audio-lab/':row('15','Cockpit Aural Warnings Lab','Trigger available cockpit warning sounds.','audio horn')
});
const excluded=Object.freeze({
 '#flightFuelService':'Requires the live cockpit Flight Phase owner.',
 '../../vector-lab/':'Vector asset development, not a pilot exercise.',
 './scale-calibration-lab/':'Artwork calibration, not a pilot exercise.',
 '../../switch-lab/':'Switch graphics and interaction prototypes.',
 '../../main-panel-lab/':'Visual main-panel interaction prototype.'
});
module.exports={details,groups,excluded};
