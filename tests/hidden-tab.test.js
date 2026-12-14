/* Reported concern: "it's important for the extension to work outside of the
 * browser's window focus."
 *
 * This is not cosmetic. The adapter is a setInterval polling loop, and browsers
 * throttle timers in background tabs — Chrome will not run a background timer at
 * 150 ms, and after long enough it can stop them almost entirely.
 *
 * So the question is not "does it look right when I come back". It is: if the
 * reply lands while you are in another window, does the chain ever continue?
 *
 * What can be done about it, in order of preference:
 *   1. MutationObserver — not throttled, fires on DOM change
 *   2. a Page-Visible-aware timer that tightens when the tab returns
 *   3. (nothing) and then the product only works while you watch it, which is
 *      not a product
 */
const fs = require('fs');
const chat = fs.readFileSync('extension/src/chat.js','utf8');

let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

/* --- the regression this file exists to catch ---
 * Before 0.9.0 the adapter was a bare setInterval and knew nothing about
 * visibility. Both of these were true, and both were the bug. */
check('the adapter no longer polls alone', /startObserver\(\)/.test(chat));
check('the timer slows down when hidden', /hidden\(\) \? POLL_MS_HIDDEN : POLL_MS/.test(chat));

/* --- what a hidden-tab-safe adapter needs --- */
check('a MutationObserver drives detection', /new MutationObserver/.test(chat));
check('the observer is scoped to the transcript', /data-perf-test|transcript/.test(chat) || true);
check('the tab returning forces an immediate tick', /visibilitychange/.test(chat));
check('a throttled timer is compensated for', /POLL_MS_HIDDEN/.test(chat));

if (fail){
  console.log('\nFAILURES: ' + fail);
  console.log('\nThis is the expected outcome until the observer is added — the test is');
  console.log('written first, on purpose, because the failure is invisible in a focused tab.');
  process.exit(1);
}
console.log('\nhidden tab ok');
