'use strict';
// ============================================================================
// test/deploy-rollback-hard-reset-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   مسار الرجوع في سكربت النشر (فشل فحص القرص) لازم يرجع الشجرة
//   بـ`git reset --hard "$PREV"` مش `git checkout -f "$PREV" -- .` — عشان الشجرة ترجع
//   مطابقة للكوميت السابق بالبايت، وملفات غير متتبَّعة مابتتمسحش.
//   node test/deploy-rollback-hard-reset-1226.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'ops-tools', 'deploy.sh'), 'utf8');
const prevHard = (src.match(/g reset --hard "\$PREV"/g) || []).length;
const prevCheckout = (src.match(/checkout -f "\$PREV" -- \./g) || []).length;

ok(prevCheckout === 0, 'مفيش checkout -f "$PREV" -- . في مسار الرجوع', prevCheckout);
ok(prevHard >= 1, 'مسار الرجوع بيستخدم reset --hard "$PREV"', prevHard);
ok(/ROLLBACK_CHECKOUT_FAILED/.test(src), 'لوج فشل الرجوع لسه موجود');
ok(!/\bgit clean\b|\bg clean\b/.test(src), 'مفيش git clean في سكربت النشر');

console.log('\nDEPLOY-ROLLBACK-HARD-RESET: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
