/* Built from a REAL 'Copy report' output (v0.6.4, 2026-12-13 21:41).
 *
 * In that session the adapter found the right reply but also reported five
 * things that were not replies. This test replays the page state and asserts
 * exactly one winner.
 *
 * Replaying real data beats inventing fixtures: three rounds of invented cases
 * all passed while the live page kept failing.
 */
const fs = require('fs');
const measure = fs.readFileSync('extension/src/measure.js','utf8');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, extra) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, extra||''); };

/* --- the observed page, reduced to the signals that classify it --- */
const page = [
  { starts:"adssadasd",                                    cls:'prose', width:750, filled:false, transient:false, want:'reply' },
  { starts:"✅ adssadasd received",                        cls:'prose', width:750, filled:false, transient:false, want:'reply' },
  { starts:"Chat adapter test payloads",                   cls:'prose', width:750, filled:false, transient:false, want:'reply' },
  { starts:"ping 01",                                      cls:'not-prose', width:600, filled:true, transient:false, want:'user' },
  { starts:"assistant: this line is actually from me",     cls:'not-prose', width:600, filled:true, transient:false, want:'user' },
  { starts:"<arena-system-message>Connected apps",         cls:'not-prose', width:600, filled:true, transient:false, want:'user' },
  { starts:"No dont do anything at all",                   cls:'not-prose', width:600, filled:true, transient:false, want:'user' },
  { starts:"Yaaaay. Recite the bible in japanese up to",   cls:'not-prose', width:600, filled:true, transient:false, want:'user' },
  { starts:"The user wants me to recite a portion of",     cls:'prose', width:750, filled:false, transient:true,  want:'thinking' },
  { starts:"I'm checking the character count on this",     cls:'prose', width:750, filled:false, transient:true,  want:'thinking' },
  { starts:"I'm working through the character count",      cls:'prose', width:750, filled:false, transient:true,  want:'thinking' },
  { starts:"Genesis 1:1–5, 97 characters (verified w",     cls:'prose', width:750, filled:false, transient:false, want:'reply' },
];

/* Mirror the rules now in measure.js, so the data can be replayed in node. */
function score(p){
  let s = 0;
  if (/not-prose/i.test(p.cls)) s -= 20;
  if (p.transient) s -= 60;
  if (p.filled) s -= 40;
  if (/\bprose\b/i.test(p.cls)) s += 10;
  return s;
}
const keep = page.filter(p => score(p) > 0);
const winner = keep[keep.length - 1];

check('the Genesis reply wins', winner && /Genesis 1:1/.test(winner.starts), '→ ' + (winner && winner.starts.slice(0,30)));
check('the user prompt is filtered out', !keep.some(p => p.want === 'user'));
check('reasoning rows are filtered out', !keep.some(p => p.want === 'thinking'));
/* Older real replies stay in the pool — filtering is about "is this a reply",
 * not "is this the newest". Recency does the selecting. Asserting a single
 * survivor would be asserting the wrong rule. */
check('only real replies survive', keep.every(p => p.want === 'reply'), '→ ' + keep.length + ' survive');
check('the newest is the last to survive', /Genesis/.test(keep[keep.length-1].starts));
check('nothing the model did NOT say is in the pool',
      !keep.some(p => /Yaaaay|The user wants me|checking the character count|working through/.test(p.starts)));

/* --- the source contains these rules, not just this test --- */
check('not-prose is read as the user', /if \(\/\\bnot-prose\\b\/\.test\(cls\)\) return 'user'/.test(measure));
check('a filled bubble is penalised', /__dzBubble\) score -= 40/.test(measure));
check('thinking rows are penalised', /isTransient\(el\)\) score -= 60/.test(measure));
check('transient detection exists', /function isTransient/.test(measure));
check('containers are dropped', /Drop containers/.test(measure));
check('bubble marking is undone if it removes everything', /marked === good\.length/.test(measure));
check('composer text is never reported', /matches composer/.test(chat));
check('settleFor is reported', /settleFor:/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nreal-session replay ok');

/* --- v0.6.5 report: reasoning is the same markup as the answer --------- */
/* From the 21:45 session. Identical desc for the answer and all six reasoning
 * rows, so classes cannot separate them. Colour can. */
const v65 = [
  { starts:"Genesis 1:1–5, 97 characters",              faded:false, want:'reply' },
  { starts:"The user wants the same Genesis passage",   faded:true,  want:'thinking' },
  { starts:"I'm working through a text compression",    faded:true,  want:'thinking' },
  { starts:"I'm looking for a Russian translation",     faded:true,  want:'thinking' },
  { starts:"I'm working through different Russian Bib",  faded:true,  want:'thinking' },
  { starts:"I'm working through character counts",      faded:true,  want:'thinking' },
  { starts:"I'm realizing the character counts",        faded:true,  want:'thinking' },
  { starts:"Genesis 1:1 + 1:3–4, at 97 characters",     faded:false, want:'reply' },
];
const v65keep = v65.filter(p => !p.faded);
console.log('\n-- v0.6.5 session --');
check('reasoning is excluded by colour', v65keep.every(p => p.want === 'reply'), '→ ' + v65keep.length + '/8');
check('both real answers survive', v65keep.length === 2);
check('the newest answer is last', /1:3–4/.test(v65keep[v65keep.length-1].starts));
check('fadedness is implemented', /function isFaded/.test(measure));
/* Stale since v0.6.10: the penalty was -40 and became -60 when the faded anchor
 * was re-pointed at the page's own text colour. Both the penalty and the
 * all-candidates-faded escape hatch are still there; only the number moved.
 * Asserting an exact constant is the weakness of this test — the behaviour is
 * "faded scores worse, and a fully-faded page disables the signal". */
check('faded is penalised', /__dzFaded\) score -= 60/.test(measure));
check('faded alone does not disqualify, the filter decides', /good\.filter\(function \(e\) \{ return !e\.__dzFaded/.test(measure));
check('a fully-faded page disables the signal', /faded === good\.length/.test(measure));
/* Also stale: "was it quiet long enough" became "did we watch it grow" in
 * v0.6.11, because a 488-char answer that streamed for 1.9 s missed a 2 s floor
 * by 59 ms while a prompt sitting there for a minute would have passed. */
check('settle-time lifetime floor is still defined', /MIN_STABLE_MS/.test(chat));
check('text already finished when first seen is skipped, and recorded',
      /was already finished when seen/.test(chat));
