import test from 'node:test';
import assert from 'node:assert/strict';
import {printedFolio,printedFolioSource} from '../printed-folios.mjs';
import {sourceHash} from '../brake-cooling.mjs';

test('physical page lookup keeps the original footer spelling and source edition',()=>{
 assert.equal(printedFolioSource.hash,sourceHash);
 for(const [page,label] of [[368,'PI-QRH.10.1'],[434,'PI-QRH.21.5'],[603,'PI.50.6'],[667,'PI-QRH.61.20'],[742,'PI.73.1']]){
  assert.equal(printedFolio(page,sourceHash),label);
  assert.equal(printedFolio(String(page),sourceHash),label);
 }
 assert.equal(printedFolio(368,'different-edition'),null);
 assert.equal(printedFolio(368),null);
 assert.equal(printedFolio(1,sourceHash),null);
 assert.equal(printedFolio('toString',sourceHash),null);
});
