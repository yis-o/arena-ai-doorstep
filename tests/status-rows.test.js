/* Reported v0.7.0: 7 reports for 3 answers. The event log shows why —
 * Agent Mode writes SEVERAL transcript messages per answer, one per step:
 *
 *   22:10:33  report  17 chars  "Searching the web"
 *   22:10:36  report  16 chars  "Searched the web"
 *   22:10:47  report 2725 chars "Searched the web\n\nYou're right — but let…"
 *
 * So a step-turn gets reported as an answer, and the status row is glued to
 * the front of the real one. Both must be fixed by removing status rows and
 * refusing to report a message that has no content left.
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

const helpers = src.slice(src.indexOf('  var STATUS_LINE'), src.indexOf('  function findTurn()'));
const { stripStatusRows } = new Function(helpers + '; return { stripStatusRows: stripStatusRows };')();

const cases = [
  ['Searching the web',                              '', 'a bare status row leaves nothing'],
  ['Searched the web',                               '', 'a bare status row leaves nothing'],
  ['Thought for 2 seconds\n\nRan commands\n1\n\nThought for 1 second', '', 'a whole step-turn leaves nothing'],
  ['Searched the web\n\nYou\'re right — but let',     'You\'re right — but let', 'the status row is stripped off the front'],
  ['Thought for 1 second\n\n🐦🐦 back on the line.',  '🐦🐦 back on the line.', 'the row is stripped, the answer kept'],
  ['Thought for 1 second\n\nRan commands\n1\n\n🐦🐦🐦 still on the wire.', '🐦🐦🐦 still on the wire.', 'count line after "Ran commands" goes too'],
];

for (const [input, want, why] of cases) {
  const got = stripStatusRows(input);
  check(why, got === want, got === want ? '' : '\n     got: ' + JSON.stringify(got));
}

check('a number on its own line is only dropped after "Ran commands"',
      stripStatusRows('1') === '1');
check('status stripping is exposed for the report', /stripStatusRows: stripStatusRows/.test(src));
check('an empty result is refused, not reported', /if \(!ttext\) return null;/.test(src));
check('the structured path does not fall through when turns exist',
      /if \(structured\.length\) \{/.test(src) && /if \(!turn\) return null;/.test(src));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nstatus rows ok');
