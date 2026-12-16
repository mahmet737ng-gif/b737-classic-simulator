import {test} from 'node:test';
import assert from 'node:assert/strict';
import {traceEquations,lookupLeadin,brakeEnergyStep,signedSum} from '../walkthrough.mjs';
import {chartSpecs} from '../chart-map.mjs';

test('cooling arithmetic uses decoded trace, actual bounds and published results',()=>{
 const cell=(x,y)=>({kind:'cell',page:398,coords:{adjusted_million_ft_lb:x},values:[y]});
 const t={name:'brake_cooling_a',axes:['adjusted_million_ft_lb'],fields:['ground_min'],node:{kind:'between',axis:'adjusted_million_ft_lb',x:11.4,lo:10,hi:12,lower:cell(10,19),upper:cell(12,32),values:[28.1]}};
 assert.match(lookupLeadin(t,398),/10 \/ 12/);
 assert.equal(lookupLeadin(t,397),'');
 assert.match(traceEquations(t)[0].lines[0],/19 \+ \(\(11.4 − 10\) ÷ \(12 − 10\)\) × \(32 − 19\) = 28.1/);
 assert.match(brakeEnergyStep({adjusted_million_ft_lb:10.4,taxi_million_ft_lb:1,residual_million_ft_lb:0,total_million_ft_lb:11.4},{taxi_miles:1}).lines[1],/10.4 \+ 1 \+ 0 = 11.4/);
 assert.equal(signedSum([5150,940,640,-130,220,210]),'5,150 + 940 + 640 − 130 + 220 + 210');
});

test('missing cooling time keeps an original table, never invented coordinates',()=>{
 const specs=chartSpecs({pages:[398],cooling_source:{pdf_page:398,category:'A'},status:'NO_EXACT_PRINTED_COOLING_CELL'});
 assert.equal(specs.length,1);
 assert.equal(specs[0].name,'brake_cooling_a');
 assert.equal(specs[0].marks,undefined);
});
