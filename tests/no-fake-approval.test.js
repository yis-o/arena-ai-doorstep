/* Reported: "the run or skip prompt reappears on every F5 so i assume the
 * extension is working just like that — every reload it 'resets'."
 *
 * Nothing was resetting. Nothing is connected, so no approval can exist to be
 * reset. The card was hard-coded demo markup, shown from the moment the panel
 * mounted — the one part of the panel that claimed state it did not have.
 *
 * A reload cannot restore a pending request that never existed. If a card is
 * visible, it means something is genuinely waiting.
 */
const fs = require('fs');
const panel = fs.readFileSync('extension/src/panel.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('the approval card starts hidden', /id="dzCard" hidden/.test(panel));
check('it is labelled a sample, not a request', /EXAMPLE/.test(panel));
check('it does not claim to be pending', !/RUN THIS\?<\/div>',\s*\n\s*'\s*<div class="cmd">move/.test(panel));
check('its buttons cannot be pressed', /id="dzRun" disabled/.test(panel) && /id="dzSkip" disabled/.test(panel));
check('it says nothing is connected', /nothing is connected/.test(panel));
check('the pill does not claim a pending approval either',
      !/id="dzPillText">1 approval/.test(panel));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nno fake approval ok');
