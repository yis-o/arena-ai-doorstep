const fs=require('fs');
const panel=fs.readFileSync('extension/src/panel.js','utf8');
// extract CSS template
const m = panel.match(/var CSS = `([\s\S]*?)`;/);
const css = m[1];
const checks = [
  ['pill via :host', ':host(.show-pill) .pill { display: flex; }'],
  ['debug via :host', ':host(.show-debug) .dbg { display: block; }'],
  ['close via :host', ':host(.show-debug) .dbg-close { display: block; }'],
  ['forced close button', ':host(.forced) .close { display: block; }'],
];
let fail=0;
for (const [name, needle] of checks){
  const ok = css.includes(needle);
  console.log((ok?'PASS':'FAIL'), name);
  if(!ok) fail++;
}
// make sure no descendant-only variants remain
for (const bad of ['.show-pill .pill {', '.show-debug .dbg {', '.show-debug .dbg-close {']){
  if (css.includes(bad)) { console.log('FAIL stale rule still present:', bad); fail++; }
}
console.log(fail? 'FAILURES: '+fail : 'all css rules ok');
process.exit(fail?1:0);
