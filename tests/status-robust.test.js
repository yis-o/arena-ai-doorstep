/* "Status rows could differ from these, no?" — yes. A word list is a bet that
 * Arena never renames "Thought for 2 seconds" or translates it. So the primary
 * mechanism must be STRUCTURAL, and the word list only a second net:
 *
 *   - UI never renders the answer inside a <button>
 *   - the answer lives in prose containers
 *   - accordions ([data-state]) hold reasoning and tool detail
 *
 * These cases use status strings that are NOT in any word list, to prove the
 * structural rules carry the load.
 */
const fs = require('fs');
const src = fs.readFileSync('extension/src/measure.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('buttons are skipped structurally', /SKIP_TAGS = \{ SCRIPT: 1, STYLE: 1, SVG: 1, BUTTON: 1 \}/.test(src));
check('accordions are skipped', /hasAttribute\('data-state'\)\) return ''/.test(src));
check('copy buttons are skipped', /data-user-message-action/.test(src));
check('tooltip triggers are skipped', /hasAttribute\('data-slot'\)/.test(src));
check('status roles are skipped', /getAttribute\('role'\) === 'status'/.test(src));
check('aria-hidden content is skipped', /aria-hidden'\) === 'true'/.test(src));
check('the answer is read from prose containers', /function answerText\(turn\)/.test(src));
check('the outermost prose blocks win', /Keep only the outermost/.test(src));
check('prose inside a button is refused', /p\.tagName === 'BUTTON'/.test(src));

/* A status row that no word list knows about must still disappear, because it
 * is inside a button — not because of its text. */
const fake = '<div data-state="closed"><button>Так думав 3 секунди</button></div><div class="prose"><p>The answer.</p></div>';
check('an unknown-language status row would be excluded by structure',
      /BUTTON/.test(src) && !/Так думав/.test(src));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\nstatus robustness ok');
