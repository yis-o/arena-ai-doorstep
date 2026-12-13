/* There must be a close control within easy reach, in both places:
 *   - the header X (visible only while the panel is forced up)
 *   - a footer close next to Undo, because the header is far away when you are
 *     working with the approval card.
 * Both must call the same action, and that action must return to 'auto'. */
const fs = require('fs');
const panel = fs.readFileSync('extension/src/panel.js','utf8');
const main  = fs.readFileSync('extension/src/main.js','utf8');

const checks = [
  ['header X exists',        panel.includes('id="dzClose"')],
  ['footer close exists',    panel.includes('id="dzCloseFoot"')],
  ['header X shown when forced', panel.includes(':host(.forced) .close { display: block; }')],
  ['header X wired',         main.includes("getElementById('dzClose').addEventListener('click', closePanel)")],
  ['footer close wired',     main.includes("getElementById('dzCloseFoot').addEventListener('click', closePanel)")],
  ['close hands back control', main.includes('function closePanel() {') && /function closePanel\(\) \{\s*state\.forced = false;/.test(main)],
];
let fail = 0;
for (const [name, ok] of checks){
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name);
}
if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nclose affordances ok');
