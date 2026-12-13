/* The debug report must be produced by a single click, and must contain enough
 * to diagnose detection without a second round trip. These assertions exist
 * because three rounds were spent asking a human to gather evidence. */
const fs = require('fs');
const main = fs.readFileSync('extension/src/main.js','utf8');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
function check(name, ok){ if (!ok) fail++; console.log((ok?'PASS':'FAIL'), name); }

check('a single button builds the report', /copyBtn\.textContent = 'Copy report'/.test(main));
check('it copies, with a visible confirmation', /Copied ✓/.test(main));
check('report includes extension version', /getManifest\(\)\.version/.test(main));
check('report includes chosen reply + stats', /detection: \{ chosen:/.test(main));
check('report includes the event log', /events: ev/.test(main));
check('report lists scored candidates', /candidates: cands/.test(main));
check('every candidate says why it scored', /score: window\.DoorstepMeasure\.replyScore/.test(main));
check('reporting cannot throw', /catch \(e\) \{ \/\* reporting must never throw \*\/ \}/.test(main));

check('event log records candidates', /note\('candidate'/.test(chat));
check('event log records reports', /note\('report'/.test(chat));
check('event log is bounded', /if \(events\.length > 30\) events\.shift\(\)/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nreport tooling ok');
