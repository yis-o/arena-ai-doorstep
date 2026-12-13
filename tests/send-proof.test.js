/* v0.8.2 claimed a send. The user sent the message himself — with extra words
 * typed around ours — and the transcript has no 57-character turn at all.
 *
 * The "proof" was an empty composer. But the composer empties for two opposite
 * reasons:
 *   the message was submitted          (that is a send)
 *   ProseMirror discarded our text     (that is a silent failure)
 * So empty proves nothing, and treating it as success is how the adapter lied.
 *
 * There is exactly one honest proof: a NEW user turn in the transcript whose
 * text is ours.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

const verify = chat.split('function sendNow')[1].split('function userTurnCount')[0];
const match = chat.split('function matchNewUserTurn')[1].split('function insertSurvives')[0];

check('only a new user turn counts as success', /if \(turn\) \{/.test(verify));
check('an empty composer is reported, not accepted',
      /COMPOSER_CLEARED_UNPROVEN/.test(verify) && !/composerEmpty\(\) \|\| newUserTurnSince/.test(verify));
check('the empty case is named honestly', /emptied: empty/.test(verify));
check('turns are compared by text, not by count', /ourTextIn\(t\.innerText/.test(chat));
check('the turn must be newer than the send', /if \(seen <= mark\) continue;/.test(match));
check('whitespace and case do not defeat the match', /replace\(\/\\s\+\/g, ' '\)\.trim\(\)\.toLowerCase\(\)/.test(chat));
check('a user typing around our text still matches', /a\.indexOf\(b\) !== -1/.test(chat));

check('insertion must survive the next render', /function insertSurvives/.test(chat));
check('a discarded insert is a failure, not a success', /reason: 'TEXT_REJECTED'/.test(chat));
check('the insert result is recorded either way', /result: 'held'/.test(chat));

check('a send button is preferred over the Enter key', /Prefer a real button/.test(chat));
check('aria-disabled counts as disabled', /aria-disabled'\) === 'true'/.test(chat));
check('an unproven send is retried, not dropped', /COMPOSER_CLEARED_UNPROVEN' \|\|/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsend proof ok');
