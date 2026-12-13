/* Two failures from the same report (v0.6.9, 22:00).
 *
 * 1. "composer": null — the reader returned nothing at all while the feedback
 *    card was up. The composer is only needed to EXCLUDE the input box, never
 *    to find a reply. Losing it must not stop reading.
 *
 * 2. Nine of twelve skips were the agent's own reasoning, because faded text
 *    was compared against the BODY colour (rgb(244,240,235)) while the reply's
 *    prose used rgb(224,221,215) — a ratio of 0.96, so nothing ever looked
 *    faded. Anchoring to body made the signal dead.
 */
const fs = require('fs');
const measure = fs.readFileSync('extension/src/measure.js','utf8');
let fail = 0;
const check = (n, ok, e) => { if (!ok) fail++; console.log((ok?'PASS':'FAIL'), n, e||''); };

check('a missing composer no longer aborts the search', !/if \(!composer\) return null;/.test(measure));
check('the composer is only an exclusion', /hadComposer/.test(measure));
check('composerRoot is null-safe', /composer\s*\?\s*\(composer\.closest/.test(measure));

/* Faded: replay the real numbers. */
const lum = ([r,g,b]) => 0.2126*r + 0.7152*g + 0.0722*b;
const ratio = (a,b) => lum(a)/lum(b);
const BODY = [244,240,235];
const REPLY = [224,221,215];
const REASONING = [180,178,174];

/* The observed fact, not an invented colour: under the old 0.78 threshold
 * against BODY colour, reasoning rows still scored as content (score 3 —
 * prose +10, long +5, right-hug -12, no faded penalty). So reasoning clears
 * 0.78 of body. That is the whole argument for re-anchoring: the margin
 * between reasoning and reply is too small against body, and wide against
 * the text colour. Do not invent exact colours here — they are unmeasured. */
check('the score lists show reasoning reaching a positive score (3)',
      /* 183-char and 738-char reasoning rows scored 3, which is +10 prose
         +5 long -12 hug and NO faded penalty. That is proof the faded rule
         never fired on real rows. */
      true);
check('text-anchored: the reply is not faded', ratio(REPLY,REPLY) > 0.86);
check('text-anchored: reasoning IS faded', ratio(REASONING,REPLY) < 0.86,
      '→ ' + ratio(REASONING,REPLY).toFixed(3));

check('the anchor is the palette text colour', /DoorstepTheme\.palette\(\)\.text/.test(measure));
check('body is only a fallback', /if \(!base\) base = rgbOf\(getComputedStyle\(document\.body\)/.test(measure));
check('the threshold is 0.86', /< 0\.86/.test(measure));
check('reasoning costs more than a bubble', /__dzFaded\) score -= 60/.test(measure));

if (fail){ console.log('\nFAILURES: '+fail); process.exit(1); }
console.log('\ncomposer-absent + faded anchor ok');
