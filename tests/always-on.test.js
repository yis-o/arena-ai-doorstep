/* "there would be no need to unarm it or arm it, it is to be on automatically"
 *
 * Every control the user had to find was a defect in disguise. Reading replies
 * is the whole point of the adapter; making it opt-in meant the user could
 * hold a broken-looking panel. It is now on from boot.
 */
const fs = require('fs');
const main  = fs.readFileSync('extension/src/main.js','utf8');
const panel = fs.readFileSync('extension/src/panel.js','utf8');
const chat  = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('no arm button in the markup', !/id="dzArm"/.test(panel));
check('no auto button in the markup', !/id="dzAuto"/.test(panel));
check('nothing in main.js references them', !/dzArm|dzAuto|armBtn|autoBtn/.test(main));
check('the adapter is switched on at boot', /window\.DoorstepChat\.arm\(\);\s*window\.DoorstepChat\.setAuto\(true\);/.test(main));
check('the header shows a live state instead', /id="dzLive"/.test(panel));
check('stats say watching, not armed', /st\.auto \? 'watching' : 'paused'/.test(main));
check('the note does not mention arming', !/Arming lets Doorstep/.test(main) && !/Arming lets Doorstep/.test(panel));
check('the manual read button remains, enabled', /id="dzRead"/.test(panel) && /readBtn\.disabled = false/.test(main));

/* Reading must still be guarded internally — no switch, but no blind reads. */
check('the adapter still tracks its own state', /function isArmed|isArmed: function/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nalways on ok');
