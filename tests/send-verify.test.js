/* Reported v0.7.5: the follow-up was typed into the composer, the log said
 * "SENT via execCommand", and the message never went anywhere. It was still
 * sitting in the input box, and Arena's feedback card was up.
 *
 * Three faults, all the same fault really — believing a send worked:
 *   1. keydown('Enter') on the editor does not send in this app
 *   2. the send result was recorded before anything was verified
 *   3. "SENT" was written to the log with no check at all
 *
 * The rule now: send, then confirm the composer is empty. Nothing else counts
 * as success.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const main = fs.readFileSync('extension/src/main.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('the send button is looked for', /function sendButton\(composer\)/.test(chat));
check('a disabled send button is detected',
      /return b\.disabled \? \{ el: b, disabled: true \}/.test(chat) ||
      /disabled: disabled \}/.test(chat));
check('disabled means it did not send', /reason: 'SEND_DISABLED'/.test(chat));
check('the button is clicked in preference to a keystroke', /btn\.el\.click\(\);/.test(chat));
/* Superseded in 0.8.4: an empty composer is not proof — ProseMirror empties it
 * both when the message is submitted and when it discards text it never knew
 * about. The proof is a new user turn. See send-proof.test.js. */
check('an empty composer is not accepted as success',
      /COMPOSER_CLEARED_UNPROVEN/.test(chat) && /if \(turn\) \{/.test(chat));
check('the verification is recorded as an event',
      /note\('send', \{ via: sent\.via, confirmed: 'user turn', ms: waited \}\)/.test(chat) &&
      /note\('send', \{\s*$/m.test(chat));
check('the public send wraps sendNow, so there is one implementation',
      /send: function \(text, onDone\) \{ sendNow\(text, onDone/.test(chat));
check('the old fire-and-forget send is gone', !/note: sent \? 'enter dispatched'/.test(chat));

check('a bounced follow-up is requeued, not lost', /follow\.reason = 'WAITING_TO_SEND'/.test(chat));
check('the stale text is cleared before retrying', /clearComposer\(\);/.test(chat));
check('it gives up eventually', /follow\.tries < 30/.test(chat));
check('the panel explains a retry', /Retrying — dismiss the feedback card/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsend verification ok');

/* ---- v0.8.1 ----
 * KeyboardEvent's constructor ignores keyCode/which; both come out 0. ProseMirror
 * decides on keyCode, so the "Enter" never was one. And the composer was checked
 * on the same tick as the send, before React had done anything.
 */
const src = chat;
check('keyCode is forced onto the event', /ev\.keyCode = 13/.test(src) && /ev\.which = 13/.test(src));
check('defineProperty is used as a fallback', /Object\.defineProperty\(ev, 'keyCode'/.test(src));
check('the verification polls instead of checking once', /setTimeout\(verify, SEND_VERIFY_STEP\)/.test(src));
check('verification has a deadline', /SEND_VERIFY_MS/.test(src));
check('a new user turn also proves the send', /newUserTurnSince/.test(src));
check('only one send is in flight at a time', /if \(sending\) return;/.test(src));
check('the send result is delivered by callback', /sendNow\(text, function \(res\)/.test(src));

if (fail){ console.log('\nFAILURES: ' + fail); process.exit(1); }
console.log('\nsend verification (v0.8.1) ok');
