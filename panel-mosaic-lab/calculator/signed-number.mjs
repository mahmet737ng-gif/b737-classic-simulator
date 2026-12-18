// Some mobile decimal keyboards omit the minus key even when the field
// supports negative adjustments. Keep the numeric keypad and own the sign.
export const signedFields=new Set(['headwind_kt','downhill_pct','uphill_pct','isa_delta_c',
 'oat_c','tat_c','temperature_c','alt_ft']);
export function normalizeNumber(value){
 return String(value).trim().replace(/[\u061c\u200e\u200f]/g,'').replace(/[−﹣－]/g,'-')
  .replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)-(d>='۰'?0x06f0:0x0660)))
  .replace(/[٫,]/g,'.');
}
export function readSignedNumber(text){
 const raw=normalizeNumber(text);
 if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw))return NaN;
 const value=Number(raw);
 return Number.isFinite(value)?value:NaN;
}
export function toggleSign(text){
 const raw=normalizeNumber(text);
 if(raw.startsWith('-'))return raw.slice(1);
 if(raw===''||raw==='+'||/^\+?0(?:\.0*)?$/.test(raw))return '-';
 return '-'+raw.replace(/^\+/,'');
}
