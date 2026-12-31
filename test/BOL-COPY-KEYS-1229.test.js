const fs = require('fs');
const path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
const block = SRC.match(/const COPIES = \{([\s\S]*?)\n\};/);
if (!block) { console.log('x COPIES block not found'); process.exit(1); }
const keys = new Set();
for (const m of block[1].matchAll(/^\s*([a-zA-Z_][a-zA-Z0-9_]*):\s*\{/gm)) keys.add(m[1]);
const ROUTER_KEYS = ['client', 'carrier', 'agent', 'owner', 'driver', 'receiver', 'consignee', 'staff', 'diesel', 'internal'];
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; } else { fail++; console.log('x ' + l); } };
ok(keys.size >= 9, 'BOL-COPY-KEYS: COPIES فيها 9 مفاتيح على الأقل (وجدنا ' + keys.size + ')');
for (const k of ROUTER_KEYS) ok(keys.has(k), 'BOL-COPY-KEYS: مفتاح «' + k + '» موجود في COPIES');
ok(keys.has('diesel'), 'BOL-COPY-KEYS: diesel موجود كمرادف للنسخة الداخلية');
ok(/const C = COPIES\[copyKey\]; if \(!C\) throw new Error/.test(SRC), 'BOL-COPY-KEYS: الحارس على المفتاح المجهول لسه موجود (مش اتشال)');
console.log('\nbol-copy-keys: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
