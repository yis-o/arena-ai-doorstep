/* Two separate facts, which I had been conflating:
 *
 *   the paste works      — the text is in the box, visible, editable, and the
 *                          message reached the model once a human pressed send
 *   the send does not    — pressing Enter (or anything else tried) submits
 *                          nothing
 *
 * The lesson: do not infer the state of one from the other. And the reading
 * behind the previous claim was invalid — 'innerText' on a contenteditable is
 * the DOM, not the editor's document, and those are the exact two things this
 * whole episode has been about disagreeing.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('the editor\'s own document is read when reachable',
      /view\.state\.doc\.textBetween/.test(chat));
check('innerText is only the fallback', /return el\.innerText \|\| '';/i.test(chat));
check('\'holds our text\' is a comparison, not an emptiness test',
      /function composerStillHolds\(el, text\)/.test(chat) &&
      /got\.indexOf\(want\.slice/.test(chat));

/* Dangerous: selectAll on the document, then insertText, replaces the page. */
check('the whole document is never selected',
      !/try \{ document\.execCommand\('selectAll'\)/.test(chat) &&
      !/document\.execCommand\('selectAll', false/.test(chat));
check('the clear path cannot delete the page either',
      /Never execCommand\('selectAll'\)/.test(chat));
check('the caret is collapsed to the end of the editor instead',
      /r\.collapse\(false\);\s+\/\/ caret at the end/.test(chat));

check('whether ProseMirror was reachable is recorded', /lastPm = /.test(chat));
check('it is reported at the moment of pressing', /pm: lastPm/.test(chat));
check('the text is confirmed present before pressing', /heldBefore: heldBefore/.test(chat));
/* 0.8.7: the press record said buttons: [] on every successful send, because it
 * used a different lookup from the one that actually clicked. Report the button
 * that was pressed. */
check('the button that was pressed is recorded', /buttons: atPress/.test(chat));
check('it is the one the click itself found', /var clicked = sendButton\(el\);/.test(chat));
check('the stale second lookup is gone', !/function buttonsNear/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\npaste vs send ok');
