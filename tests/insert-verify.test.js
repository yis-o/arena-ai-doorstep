/* v0.8.1 typed the follow-up, reported success with 57 characters, and the
 * editor was EMPTY (`empty: true` in the snapshot). The text went into the DOM
 * behind ProseMirror's back; ProseMirror's own document state never changed, so
 * it discarded the text and Send never enabled. The composer never emptied
 * because there was nothing in it.
 *
 *   inserting into the DOM is not typing
 *
 * And the snapshot's button list settled the other half: the composer row holds
 * only "Add files and connections", "Mode" and a disabled "Model". No Send. The
 * arrow is further out, unlabelled, and only exists once there is text.
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

const type = chat.split('function typeIntoComposer')[1].split('/* Sending.')[0];
const btn  = chat.split('function isSendish')[1].split('function pressEnter')[0];

check('ProseMirror itself is asked first', /tried\.push\('pm'\)/.test(type));
check('it goes through a transaction', /view\.dispatch\(view\.state\.tr/.test(type));
check('a real selection is made before execCommand', /r\.collapse\(false\)/.test(type) || /selectAllIn\(el\)/.test(type));
check('per-character input is the last resort', /tried\.push\('keys'\)/.test(type));
check('every route is measured by reading the editor back',
      /if \(\(el\.innerText \|\| ''\)\.trim\(\)\) return done\(/.test(type));
check('an empty editor is a failure, whatever the route claimed',
      /reason: 'INSERT_FAILED', tried: tried\.join/.test(type));
check('the routes tried are reported', /tried: tried\.join\(','\)/.test(type));

check('the composer\'s published container is the search scope',
      /closest\('\[data-perf-target="composer"\]'\)/.test(chat));
check('a button that is not Send is not Send', /if \(label\) return false;/.test(btn));
check('the add-files / mode / model buttons are excluded',
      /add files\|attach\|mode\|model/.test(btn));
check('an explicit Send label still wins', /a labelled button wins outright|an explicit label wins outright/.test(btn));
check('position is used when nothing is labelled', /rightSide/.test(btn));
check('insertion route is recorded', /note\('insert', \{ via: typed\.via/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\ninsert verification ok');
