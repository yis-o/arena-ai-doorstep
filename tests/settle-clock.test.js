/* Reported v0.6.6: reports dropped to ZERO. Every skip said ~750 ms.
 *
 * Cause: the "is this old enough to be a reply" clock was reset on every text
 * change. A streaming answer changes every few hundred ms, so its measured age
 * was always ~750 ms — the quiet window — and the 2 s rule rejected EVERYTHING.
 *
 * Two clocks are needed:
 *   since — when the text last changed  → decides "is it quiet yet"
 *   first — when this text first appeared → decides "is it old enough"
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, extra) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, extra||''); };

/* Replay a stream: text grows every 300 ms for 6 s, then stops. */
function run(QUIET_MS, MIN_STABLE_MS){
  let st = { node:'n1', text:'', since:0, first:0 };
  let clock = 0, reported = null;
  const poll = (ms) => { clock += ms; };
  const tick = (text) => {
    if (st.text !== text) {
      st.text = text; st.since = clock;
      if (!st.first) st.first = clock;   // first is per NODE, not per chunk
      return 'resetting';
    }
    if (clock - st.since < QUIET_MS) return 'quiet-not-reached';
    const lifetime = clock - (st.first || st.since);
    if (lifetime < MIN_STABLE_MS) return 'too-fast:' + lifetime;
    return 'REPORT';
  };
  let out = 'quiet-not-reached';
  for (let i = 0; i < 20; i++) {           // 20 chunks x 300 ms
    poll(300);
    out = tick('x'.repeat(i + 1));
  }
  for (let i = 0; i < 5; i++) {            // stop changing, keep polling
    poll(300);
    out = tick('x'.repeat(20));
  }
  return { out, lifetime: clock - st.first };
}

const good = run(700, 2000);
check('a 6-second streamed answer is reported', good.out === 'REPORT', '→ ' + good.out);
check('its measured age is the real age, not the quiet time', good.lifetime > 2000, '→ ' + good.lifetime + 'ms');

/* A prompt that is already complete when first seen must still be skipped. */
function instant(QUIET_MS, MIN_STABLE_MS){
  let st = { text:'', since:0, first:0 }, clock = 0;
  clock += 300; st.text = 'hello'; st.first = clock; st.since = clock;
  clock += 800;
  if (clock - st.since < QUIET_MS) return 'not-quiet';
  const lifetime = clock - st.first;
  return lifetime < MIN_STABLE_MS ? 'too-fast' : 'REPORT';
}
check('an already-finished prompt is still skipped', instant(700, 2000) === 'too-fast');

/* The source must keep the two clocks apart. */
check('first-seen clock exists', /first: 0/.test(chat));
check('age is measured from first sight', /Date\.now\(\) - \(settle\.first \|\| settle\.since\)/.test(chat));
check('quiet is still measured from last change', /Date\.now\(\) - settle\.since < QUIET_MS/.test(chat));

/* And the panel must say why something was skipped. */
const main = fs.readFileSync('extension/src/main.js','utf8');
check("the panel shows why the last one was skipped", /skipped · ' \+ lastSkip\.why/.test(main));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsettle clock ok');
