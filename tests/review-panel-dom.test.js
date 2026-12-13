/* The real markup, pasted from the live page, reduced but not invented:
 *
 *   <div data-perf-target="review">
 *     <div class="flex items-center justify-between">
 *       <span>Эта задача была выполнена успешно?</span>
 *       <kbd>Esc</kbd>
 *       <button aria-label="Close review panel">✕</button>   ← the way out
 *     </div>
 *     <div class="divide-y">
 *       <button>Да</button> <button>Нет</button> <button>Продолжить работу</button>
 *     </div>
 *   </div>
 *
 * Two things this fixture is here to stop me repeating:
 *
 * 1. v0.7.7 looked for [role="dialog"] — the panel has no role. Found nothing.
 * 2. v0.7.8 found the card by its votes but took the INNERMOST ancestor, which
 *    is the divide-y list. The ✕ is in the header, outside that list. So it
 *    held the card, had no close control, and fell back to Escape.
 *
 * The card must be the outermost ancestor still holding the votes.
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

/* --- minimal DOM (same shape as structured-turns.test.js) --- */
function El(cls, attrs, kids) {
  const n = {
    tag: 'DIV', cls: cls || '', attrs: attrs || {}, kids: kids || [], parent: null,
    text: '',
    get innerText() { return this.text || this.kids.map(k => k.innerText || '').join('\n'); },
    getAttribute: a => (a in n.attrs ? n.attrs[a] : null),
    setAttribute: (a, v) => { n.attrs[a] = v; },
    querySelectorAll(sel) {
      const out = [];
      const want = sel.split(',').map(s => s.trim());
      (function walk(node) {
        for (const k of node.kids) {
          if (want.some(w => k.tag === w.toUpperCase())) out.push(k);
          walk(k);
        }
      })(n);
      return out;
    },
    querySelector(sel) {
      const want = sel.startsWith('[') ? sel.slice(1, -1).split('=') : null;
      let found = null;
      (function walk(node) {
        for (const k of node.kids) {
          if (found) return;
          if (want) {
            const [a, v] = want;
            if (k.getAttribute(a) === (v || '').replace(/"/g, '')) { found = k; return; }
          } else if (k.tag === sel.toUpperCase()) { found = k; return; }
          walk(k);
        }
      })(n);
      return found;
    },
    contains(o) {
      if (o === n) return true;
      return n.kids.some(k => k.contains(o));
    },
    getBoundingClientRect: () => ({ width: 600, height: 160, right: 600 }),
    dispatchEvent() {}
  };
  kids.forEach(k => { k.parent = n; });
  n.tag = (attrs && attrs.__tag) || 'DIV';
  return n;
}
function Btn(label, aria) {
  const b = El('', { __tag: 'BUTTON', ...(aria ? { 'aria-label': aria } : {}) }, []);
  b.text = label;
  b.tag = 'BUTTON';
  b.getBoundingClientRect = () => ({ width: 20, height: 20, right: 590 });
  return b;
}

const yes = Btn('Да'), no = Btn('Нет'), cont = Btn('Продолжить работу');
const close = Btn('', 'Close review panel');
const header = El('flex items-center justify-between', {}, [El('', {}, []), close]);
header.kids[0].text = 'Эта задача была выполнена успешно?';
const list = El('divide-y', {}, [yes, no, cont]);
const card = El('bg-surface-secondary', { 'data-perf-target': 'review' }, [header, list]);
const outside = Btn('Да');                       // same word, somewhere else on the page
const page = El('', {}, [El('', {}, [outside]), card]);

/* Run measure.js against this page. */
const fakeDoc = {
  querySelector: sel => page.querySelector(sel),
  querySelectorAll: sel => page.querySelectorAll(sel),
  body: page,
  getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
  createRange: () => ({ selectNodeContents() {} }),
  dispatchEvent() {}
};
const win = { document: fakeDoc, getComputedStyle: () => ({ opacity: '1', visibility: 'visible' }) };
const gcs = () => ({ opacity: '1', visibility: 'visible', display: 'block' });
const factory = (w, d) => new Function('window', 'document', 'getComputedStyle', src + '\nreturn window.DoorstepMeasure;')(w, d, gcs);
const M = factory(win, fakeDoc);

check('module exported', !!M && typeof M.feedbackCard === 'function');

const found = M.feedbackCard();
check('the card is found', !!found);
check('it is the real card, header included', found === card);
check('the header is inside it, so the ✕ is reachable', found && found.contains(close));

const closePick = M.closeControl(found);
check('the close control is the ✕, not a vote', closePick === close);
check('never Да', closePick !== yes && closePick !== outside);
check('never Продолжить работу', closePick !== cont);

/* The attribute alone must be enough, even with no votes rendered yet. */
const bare = El('', { 'data-perf-target': 'review' }, []);
const page2 = El('', {}, [bare]);
const win2 = { document: { querySelector: s => page2.querySelector(s),
  querySelectorAll: s => page2.querySelectorAll(s), body: page2 }, getComputedStyle: () => ({ opacity: '1', visibility: 'visible' }) };
const M2 = factory(win2, win2.document);
check('found by data-perf-target before any votes exist', M2.feedbackCard() === bare);

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nreview panel dom ok');
