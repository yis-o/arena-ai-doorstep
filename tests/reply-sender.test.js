/* The reader picked up the user's own prompts. These cases pin the fix.
 *
 * Two signals are used: an explicit role attribute when the page offers one,
 * and right-alignment (user bubbles hug the right edge in a chat UI). */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');
const fn = new Function('window','document','getComputedStyle',
  src + '\nreturn { replyScore: window.DoorstepMeasure.replyScore };');
const M = fn({innerWidth:1600, innerHeight:900}, {}, ()=>({}));

function el(className, rect, parentRect){
  return {
    className: className,
    getBoundingClientRect: () => rect,
    get parentElement(){ return { getBoundingClientRect: () => parentRect }; }
  };
}

const parent = { x:400, y:0, width:800, height:600, right:1200, left:400, bottom:600 };

const cases = [
  ['assistant, role attribute',      'prose',            {x:400,y:100,width:700,height:40,right:1100,left:400}, 'assistant', true],
  ['user, role attribute',           'prose',            {x:400,y:200,width:700,height:40,right:1100,left:400}, 'user',      false],
  ['user bubble, right aligned',     'bubble user',      {x:950,y:300,width:240,height:40,right:1190,left:950}, null,        false],
  ['assistant markdown, left column','markdown prose',   {x:410,y:400,width:600,height:40,right:1010,left:410}, null,        true],
];

let fail = 0;
for (const [name, cls, rect, role, wantPositive] of cases){
  const score = M.replyScore(el(cls, rect, parent), role);
  const ok = wantPositive ? score > 0 : score <= 0;
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name, '→ score', score);
}

/* Automation must not act twice on the same reply. */
const chat = fs.readFileSync('extension/src/chat.js','utf8');
const guards = [
  ['dedupes identical replies', /if \(text === lastHandled\) return;/.test(chat)],
  ['waits for quiet before acting', /Date\.now\(\) - since < QUIET_MS/.test(chat)],
  ['stops when disarmed', /if \(!armed \|\| !auto\) return;/.test(chat)],
  ['auto is off by default', /var auto = false;/.test(chat)],
];
console.log('');
for (const [name, ok] of guards){
  if (!ok) fail++;
  console.log((ok?'PASS':'FAIL'), name);
}

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsender + automation rules ok');
