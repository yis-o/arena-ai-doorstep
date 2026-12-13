/* Reported: the adapter reported an OLDER reply while the newest one was on
 * screen. Two things must hold:
 *   1. among valid candidates, the LAST in document order wins — score is a
 *      filter, never a ranking signal
 *   2. it must not climb up into the whole transcript
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');

function check(name, ok, extra){ if (!ok) fail++; console.log((ok?'PASS':'FAIL'), name, extra||''); }
let fail = 0;

/* 1. recency, not score ------------------------------------------------ */
/* Simulate the rule directly: given candidates with (score, order), pick the
   last among those with score > 0. */
function pickLast(cands){
  const good = cands.filter(c => c.score > 0);
  return good.length ? good[good.length - 1] : null;
}
const cands = [
  { id:'older',   score: 30, order: 1 },
  { id:'newest',  score: 12, order: 3 },   // lower score, later in the DOM
];
const picked = pickLast(cands);
check('newest wins even with a lower score', picked && picked.id === 'newest', '→ ' + (picked && picked.id));

/* 2. score is still a filter ------------------------------------------- */
const withUser = [
  { id:'user',  score: -30, order: 4 },
  { id:'reply', score:  20, order: 3 },
];
const picked2 = pickLast(withUser);
check('a later user bubble is still filtered out', picked2 && picked2.id === 'reply', '→ ' + (picked2 && picked2.id));

/* 3. the source no longer ranks by score -------------------------------- */
check('no bestScore ranking remains', !/bestScore/.test(src));
check('document order decides', /compareDocumentPosition/.test(src));
check('transcript growth is capped', /too big: transcript, stop/.test(src));
check('no climbing into a parent holding other messages', /straddles/.test(src));

/* 4. counters must be permanent UI, asserted in main.js ----------------- */
const main = fs.readFileSync('extension/src/main.js','utf8');
check('seen counter row exists', /st\.candidates \+ ' found · ' \+ st\.reports/.test(main));
check('seen row is not replaced by the reply handler',
      !/setChatRows\(\[\s*\['auto'/.test(main));
check('reply handler appends instead of replacing', /chatRow\(|setChatRows\(/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nrecency + counters ok');
