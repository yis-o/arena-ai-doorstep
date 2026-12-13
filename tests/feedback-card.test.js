/* The user asked, three times, for the feedback card to be handled. Refusing
 * was over-cautious: the card takes over the composer and blocks typing.
 *
 * The line that matters is not "touch it / don't touch it", it is THIS:
 *   dismissing  (✕ / Esc)  = "not now"  → allowed, it is what the user does
 *   answering   (Да / Нет) = a vote     → never, by anything, for any reason
 */
const fs = require('fs');
const measure = fs.readFileSync('extension/src/measure.js','utf8');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('the card is looked for', /function feedbackCard\(\)/.test(measure));
check('it is recognised by its own wording', /выполнен|success|done well/.test(measure));
check('it must be small enough to be a card', /r\.width > 900 \|\| r\.height > 700/.test(measure));
check('a close control is found', /function closeControl\(card\)/.test(measure));
check('voting buttons are skipped', /VOTE\.test\(label\) \|\| CONTINUE\.test\(label\)\) continue/.test(measure));
check('votes are listed explicitly', /\^\(да\|нет\|yes\|no/.test(measure));
check('continue is listed explicitly', /продолжить\|continue/.test(measure));
check('fallback is Escape, which the card advertises', /via: 'escape'/.test(measure));
check('success is verified, not assumed', /closed: !feedbackCard\(\)/.test(measure));

check('the adapter closes it every tick', /dismissFeedback\(\)/.test(chat));
check('closing is logged', /note\('feedback', \{ result: 'closed'/.test(chat));
check('the count is in stats', /cardsClosed: dismissed/.test(chat));
check('a card failure cannot break reading', /the card is not worth a crash/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nfeedback card ok');
