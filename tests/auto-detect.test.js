/* The auto rule, as a table of cases.
 *
 * Reports a node when its TEXT CHANGES then SETTLES. Every bug reported so far
 * is one of these rows. Run with plain node — no browser. */
function makeDetector(){
  const reported = new Map();
  let settle = { node: null, text: '', since: 0 };
  const out = [];

  return {
    out,
    feed(node, text, now){                  // returns true if a report fired
      if (settle.node !== node || settle.text !== text){
        settle = { node, text, since: now };
        return false;
      }
      if (now - settle.since < 700) return false;
      if (!text) return false;
      if (reported.get(node) === text) return false;
      reported.set(node, text);
      out.push({ node, text });
      return true;
    }
  };
}

let fail = 0;
function scenario(name, steps, expectReports){
  const d = makeDetector();
  let fired = 0;
  for (const [node, text, now] of steps) if (d.feed(node, text, now)) fired++;
  const ok = fired === expectReports;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, `→ ${fired} report(s), expected ${expectReports}`);
}

/* 1. the reported bug: two replies with IDENTICAL text in different nodes */
scenario('repeating reply, new node each time', [
  ['n1', 'Lorem ipsum', 0],
  ['n1', 'Lorem ipsum', 900],     // settles → report #1
  ['n2', 'Lorem ipsum', 2000],    // new node, same words → must report again
  ['n2', 'Lorem ipsum', 2900],
], 2);

/* 2. a message that streams and then settles */
scenario('streaming then settled', [
  ['n1', 'Hel', 0],
  ['n1', 'Hello', 200],
  ['n1', 'Hello world', 400],
  ['n1', 'Hello world', 1200],    // 800ms quiet → report
  ['n1', 'Hello world', 1400],    // unchanged → silence
], 1);

/* 3. the same node polled repeatedly must not spam */
scenario('idempotent on the same node', [
  ['n1', 'One', 0],
  ['n1', 'One', 900],
  ['n1', 'One', 1800],
  ['n1', 'One', 2700],
], 1);

/* 4. a node that grows after being reported gets reported once more */
scenario('node grows after a report', [
  ['n1', 'First', 0],
  ['n1', 'First', 900],           // report
  ['n1', 'First, and more', 1500],
  ['n1', 'First, and more', 2300],// report again
], 2);

/* 5. empty text never reports */
scenario('empty text is never reported', [
  ['n1', '', 0],
  ['n1', '', 900],
], 0);

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nauto detection rules ok');
