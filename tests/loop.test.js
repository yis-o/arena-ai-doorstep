/* Chain-prompting. This is the thing that was wanted from the start, and it is
 * only safe to build now that a send is verified — before v0.8.2 the adapter
 * could not tell a sent message from a typed one, so a loop would have counted
 * its own retries as rounds and fired prompts into a composer that never sent.
 *
 * The invariant: one round = one NEW reply, then one verified send. A failed
 * send must not buy another round.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');
const panel = fs.readFileSync('extension/src/panel.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('a loop is a follow-up with steps', /followLoop: function \(text, steps\)/.test(chat));
check('the step count is bounded', /Math\.max\(1, Math\.min\(20, Number\(steps\)/.test(chat));
check('queueing a loop is logged', /note\('loop', \{ result: 'armed'/.test(chat));

/* The round bookkeeping moved into confirmedSent() in 0.9.2, so that "our text
 * is in the transcript" is recorded in exactly one place whether the send was
 * watched landing or found later. Slice on the function, not on the old inline
 * shape — a test that reads a call site breaks when the code is factored, and
 * says nothing about whether the behaviour survived. */
const afterSend = chat.split('function confirmedSent(')[1].split('function attemptFollowUp(')[0];
check('a round is only counted after a verified send',
      /follow\.step\+\+/.test(afterSend));
check('the next round is re-queued', /follow\.text = text;/.test(afterSend));
check('the retry budget is reset per round', /follow\.tries = 0;/.test(afterSend));
check('it stops at the limit', /follow\.step < follow\.max/.test(afterSend));
check('finishing is announced', /note\('loop', \{ result: 'done', sent: follow\.sent \}\)/.test(chat));
/* A failed send must reach the failure branch, which never touches follow.step. */
const failurePath = chat.split("follow.reason = res.reason || 'SEND_FAILED'")[0].split('function attemptFollowUp(')[1];
check('a failed send is not a round', !/follow\.step\+\+/.test(failurePath));

check('the loop can be stopped', /follow\.loop = false; follow\.reason = 'CANCELLED'/.test(chat));
check('progress is published for the panel', /dispatchEvent\(new CustomEvent\('doorstep:loop'/.test(chat));
check('the panel has a loop button', /id="dzLoop"/.test(panel));
check('the button stops a running loop', /if \(st\.loop \|\| st\.queued\)/.test(main));
check('the same prompt is used each round, so rounds are comparable',
      /TEST_LOOP_PROMPT/.test(main) && !/TEST_LOOP_PROMPT\s*\+\s*n/.test(main));
check('progress is shown to the user', /Round ' \+ d\.step \+ ' of ' \+ d\.of/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nloop ok');
