/* The background-tab claim has to be falsifiable after the run, not remembered.
 *
 * "It worked" is not evidence. A reply reported at 14:03:22 says nothing about
 * whether the window was in front — and if the tab was actually visible the
 * whole time, the test proves nothing about the observer at all.
 *
 * So every event carries the page's own visibility, and the trace counts them.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('every event records visibility at the moment it happened',
      /vis: hidden\(\) \? 'hidden' : 'visible'/.test(chat));
check('the trace counts hidden events', /hiddenEvents/.test(chat));
check('the trace can be copied from the panel', /dzTrace/.test(main) || /dzTrace/.test(chat));
check('the trace is exposed on the debug handle', /trace: function \(\) \{ return window\.DoorstepChat\.trace\(\); \}/.test(main));
check('visibility is shown live in the panel', /paintTrace/.test(main));

/* The timer is chosen once at startAuto() from the visibility of that moment.
 * A page loaded in a background tab would keep the slow net forever. */
check('the timer retunes when visibility changes',
      /clearInterval\(autoTimer\);[\s\S]{0,160}setInterval\(autoTick, hidden\(\) \? POLL_MS_HIDDEN : POLL_MS\)/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\ntrace ok');
