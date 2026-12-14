/* One follow-up, sent once, after the next reply.
 *
 * This is the smallest version of chained prompting and it answers one
 * question: does Agent Mode accept a message typed for it? It is deliberately
 * NOT a loop — a loop built on an unverified send would type into a page that
 * may ignore it, and the failure would look like "the reply never arrived".
 *
 * Constraints that must hold:
 *   - exactly once, never resent
 *   - never sent without a composer (the feedback card removes it)
 *   - gives up with a reason instead of retrying forever
 *   - cancellable before it fires
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');
const panel = fs.readFileSync('extension/src/panel.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('a follow-up is queued by name', /followOnce: function \(text, onDone\)/.test(chat));
check('it is one shot', /follow\.text = null;\s*\/\/ one shot: never resend/.test(chat));
/* Was: "it fires only after a reply is reported" — asserted the call sat at the
 * end of the tick, which is exactly the bug. It meant a FAILED send was only
 * retried when a reply arrived, and the only reply that could arrive was the one
 * the failed send was supposed to deliver. The live trace showed a queue waiting
 * 40 s on that. The queue is now pumped from the top of every tick, on a clock. */
check('it is pumped on every tick, not only after a report',
      /stats\.polls\+\+;[\s\S]{0,400}if \(follow\.text\) pump\(\)/.test(chat));
check('and the pump is rate-limited rather than instant', /RETRY_GAP_MS/.test(chat));
check('it waits for a composer rather than failing', /follow\.reason = 'WAITING_FOR_COMPOSER'/.test(chat));
check('it gives up with a reason', /follow\.reason = 'NO_COMPOSER'/.test(chat));
check('it can be cancelled', /cancelFollowUp: function \(\)/.test(chat));
check('its state is inspectable', /followUp: function \(\)/.test(chat));
check('the result is logged as an event', /note\('follow-up'/.test(chat));

check('there is one button for it', /id="dzFollow"/.test(panel));
/* Updated in 0.8.6: a second press still cancels, but a running LOOP is not
 * cancelled by this button — it says so instead. See loop-state.test.js. */
check('one press queues, a second cancels',
      /if \(cur\.queued\) \{\s*\n\s*window\.DoorstepChat\.cancelFollowUp\(\);/.test(main));
check('a running loop is left to the Stop button', /if \(cur\.loop\)/.test(main));
check('it refuses when there is no composer', /feedback card is in the way/.test(main));
check('the test prompt asks for an unambiguous reply', /FOLLOW-UP OK/.test(main));
check('it is described as one, not a loop', /not a loop/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nfollow-up ok');
