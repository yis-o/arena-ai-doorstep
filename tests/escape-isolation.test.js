/* Arena's feedback card closes on Escape ("Esc ✕" in its header). Our global
 * key handler also listens for Escape to hide the panel.
 *
 * The rule: we may handle Escape, but we must never swallow it for the page.
 * Otherwise the extension closes Arena's card — the exact "fighting the page"
 * behaviour we promised not to do.
 */
const fs = require('fs');
const main = fs.readFileSync('extension/src/main.js','utf8');
let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('we still handle Escape', /if \(e\.key === 'Escape'\)/.test(main));
check("we stop the event when we act on it", /e\.stopPropagation\(\)/.test(main));
check("we do NOT stop it when the panel is already off and hidden",
      /if \(state\.mode === 'off' && state\.hidden\) return;\s*\/\/ not ours to eat/.test(main));
check("the reason is written down", /closing their card for them/.test(main));
check("no preventDefault on Escape (the page may need it)",
      !/Escape[\s\S]{0,200}preventDefault/.test(main.slice(main.indexOf("e.key === 'Escape'"), main.indexOf("e.key === 'Escape'") + 300)));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nescape isolation ok');
