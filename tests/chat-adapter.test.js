/* Step 3a rules, asserted without a browser.
 *
 * The important ones are the refusals: an unarmed adapter must not read, a
 * timeout must not be handed on as a reply, and a partial reply must never be
 * treated as complete. */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

/* ---- the state machine, mirrored from waitForReply ---- */
function readingState({ armed, text, quietForMs, elapsedMs, quietMs = 700, hardMs = 90000 }){
  if (!armed) return 'NOT_ARMED';
  if (text && quietForMs >= quietMs) return 'COMPLETE';
  if (elapsedMs > hardMs) return 'TIMEOUT';
  return 'WAITING';
}

const cases = [
  ['unarmed',                  { armed:false, text:'hi', quietForMs:900, elapsedMs:1000 }, 'NOT_ARMED'],
  ['armed, still streaming',   { armed:true,  text:'hi', quietForMs:200, elapsedMs:1000 }, 'WAITING'],
  ['armed, settled',           { armed:true,  text:'hi', quietForMs:800, elapsedMs:1000 }, 'COMPLETE'],
  ['armed, nothing appeared',  { armed:true,  text:'',   quietForMs:0,   elapsedMs:91000 }, 'TIMEOUT'],
  ['armed, quiet exactly at limit', { armed:true, text:'hi', quietForMs:700, elapsedMs:5000 }, 'COMPLETE'],
];
let fail = 0;
for (const [name, input, expect] of cases){
  const got = readingState(input);
  const ok = got === expect;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, '→', got);
}

/* ---- typing strategy order ---- */
const order = ['execCommand', 'beforeinput', 'keys'];
console.log('\ntyping fallback order:', order.join(' → '));
if (!/execCommand/.test(chat) || !/beforeinput/.test(chat)) {
  console.log('FAIL: both strategies must be present'); fail++;
} else console.log('PASS both strategies present');

/* ---- the adapter must not auto-send ---- */
const typeFn = chat.slice(chat.indexOf('function typeIntoComposer'), chat.indexOf('function pressEnter'));
if (/pressEnter|keydown.*Enter/.test(typeFn)) {
  console.log('FAIL: typeIntoComposer must not send'); fail++;
} else {
  console.log('PASS typing never sends by itself');
}

/* ---- unarmed refuses to read ---- */
if (/if \(!armed\) \{ done\(\{ ok: false, reason: 'NOT_ARMED' \}\); return; \}/.test(chat)) {
  console.log('PASS unarmed adapter refuses to watch');
} else { console.log('FAIL: unarmed guard missing'); fail++; }

if (fail) { console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nchat adapter rules ok');
