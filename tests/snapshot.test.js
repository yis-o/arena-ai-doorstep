/* The snapshot tool exists because this project has spent ten releases
 * guessing at markup. It must not itself be a guess: it has to run against a
 * real-ish page without throwing, and it has to actually contain the things
 * that were guessed wrong before — the composer's buttons, the review panel,
 * the transcript turns, the published attributes.
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/snapshot.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

/* ---- tiny DOM ---- */
function mk(tag, attrs, cls) {
  const n = {
    nodeType: 1, tagName: tag.toUpperCase(), attrs: attrs || {}, className: cls || '',
    children: [], text: '', parentElement: null, disabled: false,
    get innerText() {
      const own = this.text || '';
      const kids = this.children.map(k => k.innerText).join(' ');
      return (own + ' ' + kids).replace(/\s+/g, ' ').trim();
    },
    getAttribute(a) { return a in this.attrs ? this.attrs[a] : null; },
    setAttribute(a, v) { this.attrs[a] = v; },
    get attributes() { return Object.keys(this.attrs).map(k => ({ name: k, value: this.attrs[k] })); },
    getBoundingClientRect() { return { left: 10, top: 20, width: 300, height: 40, right: 310, bottom: 60 }; },
    append(k) { k.parentElement = this; this.children.push(k); return k; },
    contains(o) { if (o === this) return true; return this.children.some(k => k.contains(o)); },
    closest(sel) {
      let n = this;
      const test = el => sel.split(',').some(s => {
        s = s.trim();
        if (s.startsWith('.')) return String(el.className).split(/\s+/).includes(s.slice(1));
        if (s.startsWith('[')) { const [a, v] = s.slice(1,-1).split('='); return el.getAttribute(a) === (v||'').replace(/"/g,''); }
        return el.tagName === s.toUpperCase();
      });
      while (n) { if (test(n)) return n; n = n.parentElement; }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      const tests = sel.split(',').map(s => s.trim());
      const match = el => tests.some(s => {
        if (s === '*') return true;
        if (s.startsWith('.')) return String(el.className).split(/\s+/).includes(s.slice(1));
        if (s.startsWith('[')) {
          const body = s.slice(1, -1);
          const eq = body.indexOf('=');
          if (eq < 0) return el.getAttribute(body) !== null;
          const a = body.slice(0, eq), v = body.slice(eq+1).replace(/"/g,'');
          return el.getAttribute(a) === v;
        }
        return el.tagName === s.toUpperCase();
      });
      (function walk(node) {
        for (const k of node.children) { if (match(k)) out.push(k); walk(k); }
      })(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  return n;
}

/* page: composer with a send arrow, review panel, one user turn, one reply */
const body = mk('body', {}, '');

const sendArrow = mk('button', { type: 'button', 'aria-label': 'Send' }, '');
sendArrow.getBoundingClientRect = () => ({ left: 280, top: 20, width: 24, height: 24, right: 304, bottom: 44 });
sendArrow.style = {};
const wrap = mk('div', {}, 'composer-shell');
const editor = mk('div', { 'contenteditable': 'true', role: 'textbox', 'aria-disabled': 'false' }, 'tiptap ProseMirror');
wrap.append(editor); wrap.append(sendArrow);
body.append(wrap);

const closeBtn = mk('button', { 'aria-label': 'Close review panel' }, '');
const yes = mk('button', {}, ''); yes.text = 'Да';
const no = mk('button', {}, ''); no.text = 'Нет';
const card = mk('div', { 'data-perf-target': 'review' }, 'bg-surface-secondary');
const head = mk('div', {}, 'flex items-center justify-between');
head.append(closeBtn); card.append(head); card.append(yes); card.append(no);
body.append(card);

const turnUser = mk('div', { 'data-agent-transcript-message': 'true', 'data-chat-message-id': 'aaaaaaaa-1' }, '');
const layout = mk('div', { 'data-user-message-layout': 'true' }, ''); layout.text = 'hello there';
turnUser.append(layout);
const turnBot = mk('div', { 'data-agent-transcript-message': 'true', 'data-chat-message-id': 'bbbbbbbb-2' }, '');
turnBot.text = 'an answer';
body.append(turnUser); body.append(turnBot);

const doc = {
  body,
  documentElement: body,
  activeElement: editor,
  querySelector: s => body.querySelector(s),
  querySelectorAll: s => body.querySelectorAll(s),
  elementFromPoint: () => closeBtn,
  getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
  createRange: () => ({ selectNodeContents() {} }),
  dispatchEvent() {}
};
const win = { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, document: doc };
const gcs = () => ({ opacity: '1', visibility: 'visible', display: 'block', pointerEvents: 'auto', cursor: 'pointer' });
const chrome = { runtime: { getManifest: () => ({ version: '0.8.0' }) } };
const location = { href: 'https://arena.ai/agent/test' };

const global_ = {};
/* v0.8.0 called itself as (function () { ... })(window) but declared no
 * parameter, so `global` was undefined and the module exported nothing.
 * The test must catch that class of bug: run the file the way the browser
 * does — as a plain script against a window — and check it registered itself. */
const run = new Function('window', 'document', 'getComputedStyle', 'chrome', 'location',
  src + '\nreturn window.DoorstepSnapshot;');
const Snap = run(win, doc, gcs, chrome, location);

check('module exported', !!Snap && typeof Snap.snapshot === 'function');

let text = '';
let threw = null;
try { text = Snap.snapshot(); } catch (e) { threw = e; }
check('snapshot does not throw on a real-ish page', !threw, threw ? String(threw.message) : '');

check('it is text, not a blob', typeof text === 'string' && text.length > 400);
check('the composer is reported', /=== COMPOSER ===/.test(text) && /tiptap/.test(text));
check('the send button is in the composer scope', /"label": "Send"/.test(text));
check('its box is included', /"box": \[\s*280/.test(text));
check('the review panel is reported', /=== REVIEW PANEL ===/.test(text));
check('the close button is found', /closeFound: true/.test(text));
check('the card html is included', /data-perf-target/.test(text));
check('transcript turns are listed', /=== TRANSCRIPT/.test(text) && /turn 0\/1/.test(text));
check('user turns are distinguished', /USER/.test(text) && /assistant/.test(text));
check('published attributes are swept', /=== PUBLISHED ATTRIBUTES ===/.test(text));
check('visible buttons are listed with labels', /=== ALL VISIBLE BUTTONS ===/.test(text));

/* The snapshot must not report our own panel as part of the page. */
check('our own panel is excluded', !/doorstep-root/.test(text));

/* A failure in one section must not cost the whole snapshot. v0.8.0 threw on
 * the first line and produced nothing at all. */
const badDoc = Object.assign({}, doc, {
  querySelectorAll: () => { throw new Error('boom'); },
  querySelector: () => { throw new Error('boom'); }
});
const SnapBad = run(win, badDoc, gcs, chrome, location);
let badText = '';
try { badText = SnapBad.snapshot(); } catch (e) { badText = 'THREW: ' + e.message; }
check('a broken page still produces output', !/^THREW/.test(badText) && badText.length > 100);
check('the failure is named, not swallowed', /SECTION FAILED/.test(badText));
check('every section is still attempted', (badText.match(/=== /g) || []).length >= 5);

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsnapshot ok');
