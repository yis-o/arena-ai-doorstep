/* Reported from the live page at 0.9.2, by reading the trace against the
 * transcript:
 *
 *   06:26:28  send confirmed "user turn" (60 ms)     <- the one real send
 *   06:26:30  follow-up "already delivered"          <- no new turn exists
 *   06:26:33  follow-up "already delivered"          <- no new turn exists
 *   06:26:33  loop done, sent: 3
 *
 * The transcript holds exactly one "Doorstep loop test" message. The counter
 * said three, the loop declared success, and nothing else was ever sent.
 *
 * Cause: the duplicate guard added in 0.9.2 marks where the transcript started
 * when the queue is armed. That mark was never moved, so round 2's check found
 * round 1's message, called it "already delivered", and incremented the round
 * counter without sending. A guard against double-sending became a guard
 * against sending.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

const confirmed = chat.split('function confirmedSent(')[1].split('function attemptFollowUp(')[0];

check('the mark moves when a message is delivered', /follow\.mark = userTurnCount\(\)/.test(confirmed));
check('it moves before the next round is re-queued',
      confirmed.indexOf('follow.mark = userTurnCount()') <
      confirmed.indexOf('follow.text = text;'));

/* The counter is our own bookkeeping and has been wrong. The transcript is the
 * record, so the trace has to state both and let them disagree out loud. */
check('the trace counts matching turns in the transcript', /turnsInTranscript/.test(chat));
check('the loop text survives the queue emptying', /follow\.loopText = text;/.test(chat));
check('one delivery is logged as one event', !/result: 'already delivered'[\s\S]{0,120}result: 'SENT'/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nno double count ok');
