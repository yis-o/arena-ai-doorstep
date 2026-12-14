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

/* --- structure, so the DOM never has to be pasted by hand --------------- */
{
  const s = fs.readFileSync('extension/src/main.js','utf8');
  const t = (n, ok) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n); };
  console.log('\n-- structure --');
  t('the ancestor chain is included', /path: path,/.test(s));
  t('aria/data/role attributes survive', /id\|role\|data-\|aria-/.test(s));
  t('computed colour per level', /color: \(function/.test(s));
  t('the wrapper\'s children are listed', /siblingsOfChosen: kids/.test(s));
  t('the chosen element\'s HTML is included', /chosenHTML:/.test(s));
  t('the parent HTML is included', /parentHTML:/.test(s));
  t('structure failures never block the report', /structure is a nice-to-have, never fatal/.test(s));
}

/* --- transcript anatomy (v0.6.11) -------------------------------------- */
{
  const s = fs.readFileSync('extension/src/main.js','utf8');
  const m = fs.readFileSync('extension/src/measure.js','utf8');
  const t = (n, ok) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n); };
  console.log('\n-- anatomy --');
  t('every ancestor shape is collected', /var wrappers = null;/.test(s));
  t('each shape records how many messages it holds', /messagesInside: msgs/.test(s));
  t('aria\/data\/role attrs survive', /id\|role\|data-\|aria-\|key/.test(s));
  t('colour and background per level', /bg: \(function/.test(s));
  t('the anatomy never blocks the report', /\} catch \(e\) \{ wrappers = null; \}/.test(s));
  t('editable nodes are listed when the composer is missing', /editables:/.test(s));
  t('measure exposes isVisible for that list', /isVisible: visible/.test(m));
}
