import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {uasSourceChart} from '../uas-source-chart.mjs';
const gz=f=>JSON.parse(gunzipSync(fs.readFileSync(new URL('../'+f+'.json.gz',import.meta.url))));
const atlas={pages:{
 "368": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    377.68595,
    556.61157
   ]
  },
  "gear-descent": {
   "box": [
    33.8843,
    379.33884,
    377.68595,
    554.54545
   ]
  }
 },
 "369": {
  "chart": {
   "box": [
    15.70248,
    55.78512,
    348.76033,
    486.36364
   ]
  }
 },
 "424": {
  "chart": {
   "box": [
    11.81305,
    61.59663,
    413.03493,
    574.62061
   ]
  }
 },
 "425": {
  "chart": {
   "box": [
    11.81305,
    61.59663,
    413.03493,
    574.62061
   ]
  }
 },
 "542": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    377.68595,
    556.61157
   ]
  },
  "gear-descent": {
   "box": [
    33.8843,
    379.33884,
    377.68595,
    554.54545
   ]
  }
 },
 "543": {
  "chart": {
   "box": [
    15.70248,
    55.78512,
    348.76033,
    486.36364
   ]
  }
 },
 "598": {
  "chart": {
   "box": [
    54.13223,
    55.78512,
    373.1405,
    532.64463
   ]
  },
  "gear-descent": {
   "box": [
    54.13223,
    369.42149,
    373.1405,
    530.99174
   ]
  }
 },
 "599": {
  "chart": {
   "box": [
    47.93388,
    55.78512,
    352.47934,
    345.45455
   ]
  }
 },
 "642": {
  "chart": {
   "box": [
    11.66667,
    61.66667,
    390.83333,
    551.66667
   ]
  }
 },
 "643": {
  "chart": {
   "box": [
    11.66667,
    61.66667,
    390.83333,
    547.5
   ]
  }
 },
 "700": {
  "chart": {
   "box": [
    11.66667,
    61.66667,
    342.5,
    546.25
   ]
  }
 },
 "701": {
  "chart": {
   "box": [
    11.66667,
    61.66667,
    345.41667,
    546.25
   ]
  }
 },
 "758": {
  "chart": {
   "box": [
    33.8843,
    55.78512,
    377.68595,
    556.61157
   ]
  },
  "gear-descent": {
   "box": [
    33.8843,
    380.99174,
    377.68595,
    554.54545
   ]
  }
 },
 "759": {
  "chart": {
   "box": [
    15.70248,
    55.78512,
    348.76033,
    486.36364
   ]
  }
 }
}};
const all={...gz('performance').tables,...gz('uas300-103').tables};
const ts=Object.values(all).filter(t=>t.name.startsWith('uas_')&&!t.name.includes('descent')&&!t.variant.startsWith('737-400'));
const marks=[];
test('every reviewed non-descent UAS lookup is registered on a source plate in each active variant',()=>{
 for(const t of ts)for(const r of t.records) {
  if(typeof r.at(-1)!=='string'||/approx|trace_partial|estimate|review_required/.test(r.at(-1))||!r.slice(0,-2).every(Number.isFinite))continue;
  const page=r.at(-2),coords=Object.fromEntries(t.axes.map((k,i)=>[k,r[i]])),values=r.slice(t.axes.length,-2);
  const c={page,coords,values}, spec=uasSourceChart(t,page,[c]);
  assert.ok(spec,JSON.stringify([t.variant,t.name,coords,page]));
  assert.equal(spec.marks[0].boxes.length,t.fields.length+2);
  assert.ok(Object.values(atlas.pages[page]??{}).some(({box:[l,top,r,b]})=>spec.marks[0].boxes.every(([x,y,w,h])=>x>=l&&y>=top&&x+w<=r&&y+h<=b)),
   'No published crop contains all exact anchors: '+JSON.stringify([t.name,coords,page,spec.marks[0].boxes]));
  marks.push([t.name,page,coords,values,spec.marks[0].boxes,spec.viewY]);
 }
 assert.equal(marks.length,715);
});
test('withholds absent weight/altitude/other flap combinations and rejects unknown plates',()=>{
 const t={name:'uas_climb_M073',fields:['pitch_deg','vs_fpm']};
 assert.equal(uasSourceChart(t,368,[{coords:{mass_kg:64000,alt_ft:35000},values:[0,0]}]),null);
 assert.equal(uasSourceChart(t,368,[{coords:{mass_kg:54000,alt_ft:25000},values:[0,0]}]),null);
 assert.equal(uasSourceChart(t,1,[{coords:{mass_kg:54000,alt_ft:35000},values:[0,0]}]),null);
});
