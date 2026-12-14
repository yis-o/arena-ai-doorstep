/* The settle clock. HISTORY MATTERS HERE — this file exists to stop a
 * regression that has already happened once.
 *
 * v0.6.6 gated reports on AGE ("must be at least 2 s old") and measured age
 * from the last text change, so a streaming answer always looked ~750 ms old
 * and EVERY reply was rejected. v0.6.7 fixed the clock but kept the age gate,
 * and a 488-character answer was then rejected at 1941 ms — 59 ms short.
 *
 * Conclusion: age is the wrong gate. Growth is the right one (see
 * growth.test.js). What remains here is the clock itself, which still has to
 * be correct so that "is it quiet yet" works.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('a quiet window still exists', /Date\.now\(\) - settle\.since < QUIET_MS/.test(chat));
check('quiet is measured from the last change', /settle\.since = Date\.now\(\)/.test(chat));
check('a first-seen clock still exists', /first: 0/.test(chat));
check('first is reset per node, not per chunk', /if \(settle\.node !== node \|\| !settle\.first\) settle\.first = Date\.now\(\)/.test(chat));

/* The regression that must never return: age used as the gate. */
check('age is NOT used to accept or reject a reply', !/lifetime < MIN_STABLE_MS/.test(chat) && !/settle\.first \|\| settle\.since\)\s*[<>]/.test(chat));
check('no 2-second floor remains in the decision path', !/if \(lifetime/.test(chat));

const main = fs.readFileSync('extension/src/main.js','utf8');
check("the panel shows why the last one was skipped", /skipped · ' \+ lastSkip\.why/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsettle clock ok');
