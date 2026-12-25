// UI-327 — ظل «فيه باقي اسحب» على جداول seo.css كان على اليمين، والجدول في RTL بيتسحب ناحية الشمال.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'seo.css'), 'utf8');

const m = css.match(/\.sx-tw\{box-shadow:inset (-?\d+)px 0/);
assert(m, 'UI-327: قاعدة ظل .sx-tw مش موجودة');
assert.strictEqual(m[1], '16', 'UI-327: الظل لسه على اليمين في RTL — المتوقع inset 16px');

assert(/\[dir="ltr"\] \.sx-tw\{box-shadow:inset -16px 0/.test(css), 'UI-327: نسخة LTR مش موجودة');
assert(/scroll-snap-type:x proximity/.test(css), 'UI-327: scroll-snap ضاع');

console.log('ui-327-seo-scroll-shadow: 4✓ 0✗');
