/* Arena's first measured header was `div.absolute.bottom-0#draggable-handle` —
 * a drag handle, not the top bar. Score must reject it. */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');
const fn = new Function('window','document','getComputedStyle',
  src + '\nreturn window.DoorstepMeasure.headerScore;');
const score = fn({innerWidth:3116}, {}, ()=>({}));

const cases = [
  ['drag handle (real failure)', 'div', 'absolute bottom-0', 'draggable-handle', 52, false],
  ['top bar with header class',  'div', 'header flex items-center', 'app-header', 52, true],
  ['toolbar',                    'div', 'toolbar', 'x', 48, true],
  ['bare 52px bar',              'div', 'flex items-center border-b', 'x', 52, true],
];

let fail = 0;
for (const [name, tag, cls, id, h, expectPositive] of cases){
  const el = { tagName: tag.toUpperCase(), className: cls, id: id,
               getAttribute: () => null };
  const s = score(el, { width: 3116, height: h }, 3116);
  const ok = expectPositive ? s > 0 : s <= 0;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, '→ score', s);
}
if (fail) { console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nheader scoring ok');
