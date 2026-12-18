// Display only: never change the variant ID used for QRH lookup.
export function aircraftLabel(variant){
 const match=/^([^@]+)@(\d{4,6})$/.exec(variant);
 return match?match[1]+' / '+String(Number(match[2])/1000)+'K':variant;
}
