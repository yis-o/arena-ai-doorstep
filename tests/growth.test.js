/* Reported v0.6.7: a 488-character answer was skipped at 1941 ms — 59 ms short
 * of a 2000 ms floor. The floor asked the wrong question.
 *
 * Age cannot separate "streamed answer" from "prompt that has been sitting
 * there". Growth can: we watch the text change. So the rule is
 *   changes >= 2  →  we saw it grow  →  it is a reply
 *   changes == 1  →  already finished when first seen  →  not a reply
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

function run(chunks, QUIET_MS){
  let st = { node:null, text:'', since:0, first:0, changes:0 }, clock = 0, out='quiet';
  // stream the text, then keep polling without changing it (as the real
  // 150ms interval does) so the quiet window can actually be reached
  let ageAtReport = null;
  for (const text of chunks.concat(Array(6).fill(chunks[chunks.length-1]))) {
    clock += 200;
    if (st.node !== 'n1' || st.text !== text) {
      if (st.node !== 'n1') st.changes = 0;
      if (st.node !== 'n1' || !st.first) st.first = clock;
      st.node = 'n1'; st.text = text; st.since = clock; st.changes++;
      continue;
    }
    if (clock - st.since < QUIET_MS) { out='quiet'; continue; }
    if (st.changes < 2) { out='skip:was already finished'; continue; }
    out = 'REPORT';
    if (ageAtReport === null) ageAtReport = clock - st.first;
  }
  return { out, changes: st.changes, age: ageAtReport === null ? clock - st.first : ageAtReport };
}

/* 1. the exact failure: a short answer that streamed briefly */
const short = run(['a','ab','abc','abc','abc','abc'], 700);
check('a briefly-streamed answer is reported', short.out === 'REPORT', '→ ' + short.out);
check('it did NOT need to be 2 seconds old', short.age < 2000, '→ ' + short.age + 'ms');

/* 2. a prompt already complete when first seen is still refused */
const prompt = run(['Yaaaay. Recite the bible'], 700);
check('an already-finished prompt is skipped', prompt.out.startsWith('skip'), '→ ' + prompt.out);

/* 3. a long one streams too */
const long = run(Array.from({length: 40}, (_,i) => 'x'.repeat(i+1)), 700);
check('a long answer is reported', long.out === 'REPORT', '→ ' + long.out + ' / ' + long.changes + ' changes');

/* 4. the source no longer uses age as the gate */
check('age is not the gate any more', !/lifetime < MIN_STABLE_MS/.test(chat));
check('growth is the gate', /settle\.changes < 2/.test(chat));
check('change count resets per message', /if \(settle\.node !== node\) settle\.changes = 0/.test(chat));
check('the skip reason names the real cause', /was already finished when seen/.test(chat));
check('change count is visible in stats', /seenChanges: settle\.changes/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\ngrowth rule ok');
