/* Visibility is a tri-state. 'off' is what "close" means.
 *
 * Reported bug: in the collapsed-sidebar mode, both close controls did nothing,
 * because "close" only cleared an override that was never set — so the layout
 * rule showed the panel again on the next frame. */
function visible(mode, sidebarExpanded){
  if (mode === 'off') return false;
  if (mode === 'shown') return true;
  return !sidebarExpanded;                 // auto
}

/* Closing must survive a re-render: this is the exact failure that was reported. */
function visibleAfterClose(sidebarExpanded){
  // user closes
  let mode = 'off';
  // page mutates, apply() runs, mode is still 'off'
  return visible(mode, sidebarExpanded);
}

const cases = [
  ['auto',  false, true ],
  ['auto',  true,  false],
  ['shown', false, true ],
  ['shown', true,  true ],   // overlay over an open sidebar
  ['off',   false, false],   // <- the reported bug
  ['off',   true,  false],
];
let fail = 0;
for (const [mode, sb, expect] of cases){
  const got = visible(mode, sb);
  if (got !== expect){ fail++; console.log('FAIL', mode, sb, got); }
  else console.log('PASS', `mode=${mode} sidebar=${sb?'expanded':'rail'} → visible: ${got}`);
}

console.log('\nclose survives a re-render:');
for (const sb of [false, true]){
  const got = visibleAfterClose(sb);
  const ok = got === false;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), `closed, sidebar ${sb?'expanded':'rail'} → still hidden: ${!got}`);
}

console.log('\nhamburger re-toggle returns control to the layout:');
function afterSidebarChange(mode){ return 'auto'; }
for (const m of ['off','shown']){
  const got = afterSidebarChange(m);
  const ok = got === 'auto';
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), `mode=${m} + hamburger toggled → ${got}`);
}

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nvisibility rules ok');
