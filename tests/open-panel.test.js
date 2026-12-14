/* "open panel" must never pin our panel over Arena's sidebar.
 *
 *   sidebar collapsed  → just show ours
 *   sidebar expanded, toggle found → click theirs, then show ours
 *   sidebar expanded, no toggle    → refuse and say so
 */
function openPanel(sidebarExpanded, hasToggle){
  if (!sidebarExpanded) return 'shown';
  if (!hasToggle) return 'no-toggle';
  return 'collapsed-sidebar';
}
const cases = [
  ['collapsed',                    false, false, 'shown'],
  ['expanded + toggle',            true,  true,  'collapsed-sidebar'],
  ['expanded + no toggle',         true,  false, 'no-toggle'],
];
let fail = 0;
for (const [name, expanded, hasToggle, expect] of cases){
  const got = openPanel(expanded, hasToggle);
  const ok = got === expect;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, '→', got);
}
if (fail) { console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nopen-panel rules ok — no overlay path exists');
