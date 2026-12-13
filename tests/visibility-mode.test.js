/* Visibility is a tri-state, not a boolean.
 *
 *   mode 'auto'  → follow the layout (hide when Arena's sidebar is expanded)
 *   mode 'shown' → stay up, becoming an overlay over an expanded sidebar
 *   mode 'off'   → stay down, even in the empty strip
 *
 * The pill toggles between 'shown' and 'off'. Without 'off', a "hide" request
 * is undone by the layout on the next frame — the panel flashes and returns. */
function visible(mode, sidebarExpanded){
  if (mode === 'off') return false;
  if (mode === 'shown') return true;
  return !sidebarExpanded;              // auto
}
function pillLabel(mode, sidebarExpanded, requestPending){
  if (requestPending) return '1 approval';
  return visible(mode, sidebarExpanded) ? 'hide' : 'doorstep';
}

const cases = [
  // mode,    sidebar, hidden?,  expectVisible
  ['auto',    false,           true ],
  ['auto',    true,            false],
  ['shown',   false,           true ],
  ['shown',   true,            true ],   // overlay over an open sidebar
  ['off',     false,           false],   // the case a boolean could not express
  ['off',     true,            false],
];
let fail = 0;
for (const [mode, sb, expect] of cases){
  const got = visible(mode, sb);
  const ok = got === expect;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), `mode=${mode} sidebar=${sb?'expanded':'rail'} → visible: ${got}`);
}

console.log('\npill label:');
const labels = [
  ['shown', false, false, 'hide'],
  ['off',   false, false, 'doorstep'],
  ['auto',  true,  true,  '1 approval'],
];
for (const [mode, sb, pending, expect] of labels){
  const got = pillLabel(mode, sb, pending);
  const ok = got === expect;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), `mode=${mode} pending=${pending} → "${got}"`);
}
if (fail) { console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nvisibility rules ok');
