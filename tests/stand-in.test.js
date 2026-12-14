/* Which stand-in should appear when the panel is hidden?
 * Replaces the "pill or bubble?" decision with three explicit cases, because
 * getting it wrong means an approval is invisible or a click does nothing. */
function standIn(panelHidden, requestWaiting){
  if (!panelHidden) return 'panel';
  return requestWaiting ? 'bubble' : 'pill';
}
const cases = [
  ['panel shown, nothing waiting',      false, false, 'panel'],
  ['panel shown, request waiting',      false, true,  'panel'],
  ['panel hidden, request waiting',     true,  true,  'bubble'],
  ['panel hidden, nothing waiting',     true,  false, 'pill'],
];
let fail = 0;
for (const [name, hidden, waiting, expect] of cases){
  const got = standIn(hidden, waiting);
  const ok = got === expect;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, '→', got);
}
console.log(fail ? '\nFAILURES: ' + fail : '\nstand-in rules ok');
process.exit(fail?1:0);
