import test from 'node:test';
import assert from 'node:assert/strict';
import {signedFields,readSignedNumber,toggleSign} from '../signed-number.mjs';
test('mobile sign key works before or after entering magnitude',()=>{
 assert.equal(toggleSign(''),'-');assert.equal(toggleSign('0'),'-');
 assert.equal(toggleSign('5'),'-5');assert.equal(toggleSign('-5'),'5');
 assert.equal(toggleSign('+4.5'),'-4.5');
 assert.equal(readSignedNumber('-5'),-5);
 assert.equal(readSignedNumber('-.4'),-.4);
 assert.ok(signedFields.has('headwind_kt')&&signedFields.has('downhill_pct'));
 assert.ok(!signedFields.has('mass_kg'));
});
test('accepts localized keypad digits and rejects partial or malformed entries',()=>{
 assert.equal(readSignedNumber('−۵٫۵'),-5.5);
 assert.equal(readSignedNumber('\u061c-٢,٥'),-2.5);
 for(const x of ['','-',' + ','2-','-++4','4,5.6','1 5','Infinity','5e2'])assert.ok(Number.isNaN(readSignedNumber(x)),x);
});
