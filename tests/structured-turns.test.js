/* Arena publishes real turn boundaries. Confirmed from a live report:
 *
 *   <div id="chat-message-UUID" data-agent-transcript-message="true"
 *        data-chat-message-id="UUID">
 *     <div data-user-message-layout="true">   only on the USER's turn
 *     <div data-state="closed"><button>Thought for 1 second</button>
 *       <div>…reasoning…</div></div>          Radix accordion
 *
 * So the entire scoring/colour/timing apparatus is unnecessary on Arena. This
 * replays real markup through the structured path and asserts that the reply
 * text comes out exactly, with no reasoning and no prompt.
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

/* --- minimal DOM so measure.js can run in node ------------------------ */
class El {
  constructor(tag, attrs, kids){
    this.tagName = tag.toUpperCase(); this.nodeType = 1;
    this.attrs = Object.assign({}, attrs); this.childNodes = kids || [];
    this.childNodes.forEach(k => k.parent = this);
    this.className = this.attrs.class || '';
    this.id = this.attrs.id || '';
    this.style = {};
  }
  getAttribute(n){ return this.attrs[n] !== undefined ? this.attrs[n] : null; }
  hasAttribute(n){ return this.attrs[n] !== undefined; }
}
class Txt { constructor(t){ this.nodeType = 3; this.nodeValue = t; } }
const t = (s) => new Txt(s);
const h = (tag, attrs, ...kids) => new El(tag, attrs, kids);

function prose(s){ return h('div', {class:'prose prose-base'}, h('p', {}, t(s))); }

const reasoning = h('div', {'data-state':'closed'},
  h('button', {}, h('p', {}, t('Thought for 1 second'))),
  h('div', {}, prose('The user wants me to generate the same 300-character text.'))
);

const userTurn = h('div', {'data-agent-transcript-message':'true','data-chat-message-id':'u1','id':'chat-message-u1'},
  h('div', {'data-user-message-layout':'true'}, prose('Do it again but this time in a message instead'))
);
const replyTurn = h('div', {'data-agent-transcript-message':'true','data-chat-message-id':'a1','id':'chat-message-a1'},
  reasoning,
  prose('🐦🐦🐦 still on the wire, unbothered by the treat.')
);

/* The selectors and helpers, extracted so they can be exercised for real. */
const helper = src.slice(src.indexOf('  var TURN ='), src.indexOf('  function findLastReply(composer)'));
const api = new Function('document', 'visible', helper + `
  return { findTurn: findTurn, textOf: textOf, cleanText: cleanText, USER_TURN: USER_TURN };`
);
const dom = { querySelectorAll: (sel) => sel === '[data-agent-transcript-message]' ? [userTurn, replyTurn] : [] };
const { findTurn, textOf, cleanText } = api(dom, () => true);

const turn = findTurn();
check('the newest non-user turn is chosen', turn === replyTurn);

const text = cleanText(textOf(turn, true));
check('the reply text is exact', text === '🐦🐦🐦 still on the wire, unbothered by the treat.', '→ ' + JSON.stringify(text));
check('the reasoning is excluded', !/The user wants me/.test(text));
/* The user turn DOES have text — it must simply never be the selected one.
 * Asserting it was empty would be asserting the wrong thing. */
check('the user turn can be read but is never selected',
      /Do it again/.test(cleanText(textOf(userTurn, true))) && turn !== userTurn);

/* The fallback still exists for pages without these attributes. */
check('a fallback path is kept', /if \(!candidates.length\)|var candidates = document.querySelectorAll/.test(src));
check('the structured path is tried first', src.indexOf('findTurn()') < src.indexOf('var candidates = document.querySelectorAll'));

/* The growth rule must not apply to structured turns. */
const chat = fs.readFileSync('extension/src/chat.js','utf8');
check('turn-based replies skip the growth gate', /if \(!structured && settle\.changes < 2\)/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nstructured turns ok');
