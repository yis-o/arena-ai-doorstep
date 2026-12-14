/* Reported v0.7.2: arming reported a 1175-character reply that had been on
 * screen for minutes. Automation must start from "now": history is marked
 * seen, not handed on.
 *
 * This matters more than it looks. The natural next step is chain-prompting —
 * the extension sends a follow-up and reads the answer. Doing that while
 * arming reports old messages means the loop would reply to its own history.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('a baseline exists', /function baseline\(\)/.test(chat));
check('arming takes a baseline', /armed = true;\s*baseline\(\);/.test(chat));
check('turning automation on takes a baseline', /if \(auto\) \{ baseline\(\); startAuto\(\); \}/.test(chat));
check('the baseline records existing assistant turns only',
      /data-user-message-layout/.test(chat) && /reported\.set\(t, txt\)/.test(chat));
check('the baseline is reflected in stats', /baseline: reported\.size/.test(chat));
check('the baseline is exposed for tests', /baseline: function \(\)/.test(chat));

/* Typing must refuse when there is no composer — the feedback card removes it. */
check('typing checks for a composer first', /if \(!this\.canType\(\)\) return \{ ok: false, reason: 'NO_COMPOSER' \}/.test(chat));
check('canType is exposed', /canType: function \(\)/.test(chat));
check('the panel shows whether it can send', /'send', window\.DoorstepChat\.canType\(\)/.test(main));
/* The adapter is now always on, so "arming" no longer has a moment to
 * explain. History is still excluded — by the baseline taken at boot. */
check('the adapter turns itself on at boot', /DoorstepChat\.arm\(\);\s*window\.DoorstepChat\.setAuto\(true\);/.test(main));
check('there is no arm switch left to press', !/dzArm|dzAuto/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nbaseline ok');
