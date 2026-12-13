/* Three attempts to close Arena's feedback card.
 *
 * v0.7.7 looked for [role="dialog"] / [aria-modal] — found nothing, because the
 * card is rendered inline in the transcript with no role at all. cardsClosed
 * stayed 0 while the card blocked every send.
 *
 * It is now found by what it contains: two or more vote buttons sharing an
 * ancestor. That survives any layout, role, or class change.
 *
 * The line that matters is not "touch it / don't touch it":
 *   dismissing  (✕ / Esc)  = "not now"  → allowed, it is what the user does
 *   answering   (Да / Нет) = a vote     → never, by anything, for any reason
 */
const fs = require('fs');
const measure = fs.readFileSync('extension/src/measure.js','utf8');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('the published attribute is used first', /querySelector\('\[data-perf-target="review"\]'\)/.test(measure));
check('found by its vote buttons, not by a role', /VOTE\.test\(label\) \|\| CONTINUE\.test\(label\)\) votes\.push/.test(measure));
check('two votes are required before calling it a card', /if \(votes\.length < 2\) return null/.test(measure));
check('the OUTERMOST card-like ancestor wins, so the header is included',
      /if \(inside < 2\) break;/.test(measure) && /card = node;/.test(measure));
check('the walk stops above the votes', /gone above the votes/.test(measure));
check('no reliance on role=dialog', !/role="dialog"/.test(measure.split('function feedbackCard')[1].split('function closeControl')[0]));
check('the card must be a sensible size', /r\.width < 1000 && r\.height < 800/.test(measure));
check('votes are listed explicitly', /\^\(да\|нет\|yes\|no/.test(measure));
check('continue is listed explicitly', measure.indexOf('CONTINUE = /(продолжить') > -1);
check('close control is never a vote', /VOTE\.test\(label\) \|\| CONTINUE\.test\(label\)\) continue/.test(measure));
check('a close label containing more than the word close still matches',
      /\/close\|dismiss\|esc\|закрыть\/i\.test\(label\)/.test(measure));
check('otherwise nearest the top-right', /r\.right > bestRight/.test(measure));
check('fallback is Escape', /via: 'escape'/.test(measure));
check('success is verified', /closed: !feedbackCard\(\)/.test(measure));

check('the adapter closes it every tick', /dismissFeedback\(\)/.test(chat));
check('closing is logged', /note\('feedback'/.test(chat));
check('the count is in stats', /cardsClosed: dismissed/.test(chat));
check('a card failure cannot break reading', /the card is not worth a crash/.test(chat));

/* Sending: the wrapper classes are Tailwind, so matching on "composer" finds
 * nothing and the code fell back to a keystroke that does not send. */
const btn = chat.split('function isSendish')[1].split('function pressEnter')[0];
check('the send button is found in the composer\'s published container',
      /data-perf-target="composer"/.test(chat) && /function composerScope/.test(chat));
check('submit buttons count as send', /getAttribute\('type'\) === 'submit'/.test(btn));
check('Russian send labels count', /отправ/.test(btn));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nfeedback card ok');
