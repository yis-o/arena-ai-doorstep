/* Two reported bugs, frozen:
 *   1. the reader picked up the USER's own prompt
 *   2. auto mode acted once and then went silent, because dedupe keyed on the
 *      reply TEXT — an agent repeating "Lorem ipsum" was caught once forever
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');
const fn = new Function('window','document','getComputedStyle',
  src + '\nreturn { replyScore: window.DoorstepMeasure.replyScore,' +
        ' isChrome: window.DoorstepMeasure.isChrome,' +
        ' looksLikeLabel: window.DoorstepMeasure.looksLikeLabel };');
const M = fn({innerWidth:1600, innerHeight:900}, {}, ()=>({}));

function el(className, rect, parentRect){
  return {
    className: className,
    innerText: '',
    getBoundingClientRect: () => rect,
    get parentElement(){ return { getBoundingClientRect: () => parentRect }; }
  };
}
const parent = { x:400, y:0, width:800, height:600, right:1200, left:400 };

let fail = 0;
function check(name, ok){ if (!ok) fail++; console.log((ok?'PASS':'FAIL'), name); }

/* ---- sender ---- */
const assistant = el('prose markdown', {x:400,y:100,width:700,height:40,right:1100,left:400}, parent);
assistant.innerText = 'Sit amet, consectetur adipiscing elit. '.repeat(4);
check('assistant markdown scores positive', M.replyScore(assistant, 'assistant') > 0);

const userBubble = el('bubble user', {x:950,y:300,width:240,height:40,right:1190,left:950}, parent);
userBubble.innerText = 'Lorem Ipsum Dolor?';
check('right-aligned user bubble scores negative', M.replyScore(userBubble, null) <= 0);

/* ---- the filename chip that was mistaken for a reply ---- */
const chip = el('attachment file-chip', {x:300,y:10,width:180,height:18,right:480,left:300}, parent);
chip.innerText = 'doorstep-test-payloads.md';
check('filename chip is recognised as a label', M.looksLikeLabel('doorstep-test-payloads.md'));
check('filename chip scores negative', M.replyScore(chip, null) <= 0);
check('real prose is not a label', !M.looksLikeLabel('Sit amet, consectetur adipiscing elit.'));

/* ---- page chrome ---- */
const feedback = el('feedback-prompt', {x:400,y:500,width:400,height:30,right:800,left:400}, parent);
feedback.innerText = 'Did the agent do a good job?';
check('feedback prompt is chrome', M.isChrome(feedback));

/* ---- automation lives in auto-detect.test.js; here we only assert the guards ---- */
const chat = fs.readFileSync('extension/src/chat.js','utf8');
check('auto is off by default', /var auto = false;/.test(chat));
check('auto tick stops when disarmed', /if \(!armed \|\| !auto\) return;/.test(chat));
check('reports are keyed per node and text', /reported\.get\(node\) === text/.test(chat));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nsender + automation rules ok');
