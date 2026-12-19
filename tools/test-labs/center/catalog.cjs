'use strict';
// Names indicate what a pilot can exercise. Boilerplate/authoring and tools
// requiring a running cockpit stay out of the standalone list.
const groups=Object.freeze({
 cockpit:'Cockpit fundamentals',air:'Air & pressurization',autoflight:'Automatic flight',
 power:'Electrical power',engines:'Engines & APU',fire:'Fire protection',controls:'Flight controls',
 instruments:'Instruments & displays',nav:'Flight management & navigation',warning:'Warning systems',benches:'Instrument & control benches'
});
const row=(group,title,detail,alias='')=>({group,title,detail,alias});
const details=Object.freeze({
 '../../interactive-panel-test/':row('benches','Cockpit Controls Bench','Exercise individual valves and switches in an interactive bench.'),
 '../../trainer-lab/':row('cockpit','Cockpit Procedure Trainer','Open the separate cockpit practice environment.'),
 '../lights-test/':row('cockpit','Annunciator & Lighting Lab','Exercise lighting and annunciator indications.','lamps master caution'),
 '../../pneumatics-lab/':row('air','Pneumatics & Bleed Air Lab','Change bleed sources and observe pneumatic indications.','pack duct'),
 '../../cpcs-lab/':row('air','CPCS Cabin Pressurization Lab','Exercise the CPCS controls and cabin response.','cabin pressure'),
 '../../dcpcs-lab/':row('air','DCPCS Cabin Pressurization Lab','Exercise the digital pressurization controller.','cabin pressure'),
 '../mcp-panel/':row('autoflight','MCP Controls Lab','Practice the Mode Control Panel selectors and buttons.','autopilot'),
 './speed-limit-ch4-lab.html':row('autoflight','AFDS & Speed Limits Lab','Exercise AFDS speed-limit cases and their indications.','mcp automation'),
 '../../bus-consumer-test-lab/v3.html':row('power','Electrical Bus Consumers Lab','Explore how electrical buses feed their loads.','ata 24'),
 '../../electrical-lab/':row('power','Electrical Supply Lab','Operate electrical sources and observe bus switching.'),
 '../../electrical-load-lab/':row('power','Electrical Load Lab','Explore electrical consumption and load behavior.'),
 '../../acdc-metering-lab/':{...row('benches','AC/DC Metering Bench','Use the source selectors and electrical meters; photo geometry is provisional.'),destination:'../../acdc-metering-lab/photo-stage.html?v=OH10-PHOTO-STAGE-CLEAN-0009'},
 '../../cb-panel-lab/':row('power','Circuit Breaker Lab','Operate the circuit breaker panel.','cb'),
 '../../isn-electrical-pack-lab/':row('power','Electrical System Integration Lab','Exercise generation, distribution and related indication.','isn pack'),
 '../apu-test-lab/':row('engines','APU Operation Lab','Practice APU controls and monitor its indications.'),
 '../engine-test-lab/':row('engines','Engine Operation Lab','Operate the engine controls and read the instruments.'),
 '../../isn-ecu-start-lab/':row('engines','Engine ECU Start Lab','Exercise ECU start logic and its indications.'),
 '../../isn-start-sequence-lab/':row('engines','Engine Start Sequence Lab','Follow the engine startup sequence and state changes.'),
 './n1-egt-precision-lab.html':row('benches','N1 & EGT Indication Bench','Compare the instrument artwork and displayed values.'),
 '../../fire-protection-lab/':row('fire','Fire Detection & Protection Lab','Exercise fire protection and warning scenarios.'),
 '../../fire-handle-lab/':row('fire','Fire Handle Lab','Practice handle operation and resulting indications.'),
 '../le-devices/':row('controls','Leading Edge Devices Lab','Exercise leading edge flap and slat indications.','flaps'),
 './instrument-lab/':row('benches','Cockpit Instrument Photo Bench','Inspect instrument faces and exercise the displayed indications.','photo gauges'),
 '../../eadi-attitude-lab/':row('instruments','EADI Attitude Lab','Exercise attitude display inputs and indications.'),
 '../../efis-display-lab/':row('instruments','EFIS Display Lab','Explore the EFIS display modes and symbology.','ehsi radar'),
 './speed-tape-lab.html':row('instruments','Airspeed Tape Lab','Exercise speed-tape indications.','speed bug'),
 './clock-test-lab-v3.html':row('instruments','Cockpit Clock Lab','Operate the cockpit clock controls.','utc gmt chronograph'),
 '../../cdu-standalone-v6/':row('nav','CDU Standalone Trainer','Practice CDU entry and use the EHSI and EFIS control panel.','fmc flight plan rte'),
 '../irs-test-lab/':row('nav','IRS Alignment Lab','Operate the IRS controls and observe alignment indications.','inertial position'),
 './tcas-lab/':row('warning','TCAS Scenario Lab','Load a simulated traffic and advisory scenario.','traffic ra ta'),
 '../../stall-warning-lab/':row('warning','Stall Warning Lab','Run stall warning and stick-shaker scenarios.'),
 '../../audio-lab/':row('warning','Cockpit Aural Warnings Lab','Trigger available cockpit warning sounds.','audio horn')
});
const excluded=Object.freeze({
 '#flightFuelService':'Requires the live cockpit Flight Phase owner.',
 '../../vector-lab/':'Vector asset development, not a pilot exercise.',
 './scale-calibration-lab/':'Artwork calibration, not a pilot exercise.',
 '../../switch-lab/':'Switch graphics and interaction prototypes.',
 '../../main-panel-lab/':'Visual main-panel interaction prototype.'
});
module.exports={details,groups,excluded};
