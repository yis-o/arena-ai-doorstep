/* Reported from the live page: a loop armed at 06:18:19 sent once at 06:19:00,
 * the send came back COMPOSER_CLEARED_UNPROVEN, the queue said "retrying", the
 * reply to it arrived at 06:19:06 and was read — and then nothing happened for
 * the next forty seconds. follow.sent stayed 0.
 *
 * The loop stalled on its own failure. Two separate causes, both here.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

/* Cause 1: the retry had no clock.
 * attemptFollowUp() was only reached at the END of autoTick, after a new reply
 * was reported. A failed send therefore waited for a reply that could only
 * arrive if the send had worked. Every early return in the tick — no reply
 * node, no composer, unknown page — also skipped the queue entirely. */
const tickStart = chat.slice(chat.indexOf('function autoTick'), chat.indexOf('function autoTick') + 700);
check('the queue is pumped before the tick can return early',
      /stats\.polls\+\+;[\s\S]{0,400}if \(follow\.text\) pump\(\)/.test(tickStart));
check('a report is no longer the only thing that drives a send',
      !/if \(follow\.text\) attemptFollowUp\(\);\s*\n\s*}/.test(chat));

/* And not instantly: putting the same text back into the same editor within
 * milliseconds is how this session produced duplicate turns. */
check('retries are spaced out', /RETRY_GAP_MS/.test(chat) && /Date\.now\(\) - _lastAttemptAt < RETRY_GAP_MS/.test(chat));

/* Cause 2: an unproven send is ambiguous, not failed.
 * The window was 1200 ms — shorter than one slow render — and the reply it
 * produced proves the message did go out. Retrying on that basis duplicates it. */
check('the verification window is longer than a single render',
      /var SEND_VERIFY_MS = (\d+)/.test(chat) &&
      Number(/var SEND_VERIFY_MS = (\d+)/.exec(chat)[1]) >= 2000);
check('one last look for the turn before calling it unproven',
      /var late = matchNewUserTurn\(sent\.mark, text\)/.test(chat));

/* And before a retry, ask whether a previous attempt already landed. */
check('a retry checks for an earlier delivery first',
      /if \(matchNewUserTurn\(follow\.mark, text\)\)/.test(chat));
check('the queue remembers where the transcript started', /mark: userTurnCount\(\)/.test(chat));

/* Round bookkeeping lives in one place, so "sent" cannot be counted twice. */
check('delivery is recorded in one function', /function confirmedSent\(/.test(chat));
check('the success path goes through it', /if \(res\.ok\) \{ confirmedSent\(text, res\.via\); return; \}/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nretry pump ok');
