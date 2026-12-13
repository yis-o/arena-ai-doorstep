/* The loop ran once, not three times. The log shows why:
 *
 *   22:46:41  loop       armed  steps 3
 *   22:46:43  loop       armed  steps 3     <- armed again
 *   22:46:47  follow-up  queued chars 57    <- a ONE-SHOT replaced the loop
 *
 * 'Follow-up: one' pressed a few seconds later overwrote the loop's state with
 * a single-shot follow-up. One send, then nothing. The user saw one round and
 * reasonably blamed the loop.
 *
 * Two controls, one piece of state. Whichever wins must say so, and must never
 * silently replace the other.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('every follow state has every field', /function newFollow\(text, extra\)/.test(chat));
check('loop and step are always present, never conditional',
      /loop: false, step: 0, max: 1/.test(chat));

check('a one-shot refuses to replace a running loop',
      /if \(follow\.loop && \(follow\.text \|\| follow\.step < follow\.max\)\)/.test(chat));
check('the refusal is reported, not swallowed', /refused: 'LOOP_RUNNING'/.test(chat));
check('a second loop refuses to restart the first', /refused: 'ALREADY_RUNNING'/.test(chat));

check('the panel warns instead of replacing', /A loop is running \(round /.test(main));
check('the panel surfaces a refusal', /Already running: ' \+ started\.refused/.test(main));
check('the panel checks the result of starting', /var started = window\.DoorstepChat\.followOnce/.test(main) &&
      /var started = window\.DoorstepChat\.followLoop/.test(main));

check('an exhausted loop announces its finish', /follow\.step >= follow\.max\) \{\s*\n\s*follow\.loop = false;\s*\n\s*note\('loop', \{ result: 'done'/.test(chat));
check('each round records what has been sent', /result: 'waiting', step: follow\.step \+ 1, of: follow\.max, sent: follow\.sent/.test(chat));
check('finishing reports rounds sent out of rounds planned',
      /'Loop finished: ' \+ d\.sent \+ ' of '/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nloop state ok');
