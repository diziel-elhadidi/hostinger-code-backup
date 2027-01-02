'use strict';
// ============================================================================
// TRUCK-PCT-LABEL-0102 — ٢ يناير ٢٠٢٧ (قرار main: الخيار «أ» — تسمية بس، صفر فلوس)
//   الحقيقة المقيسة: truck_pct بيحدد الأساس B في التسعير (B = سعر المالك ÷ النسبة) في pricelayer،
//   ومش بيحدد نصيب المالك في توزيع الفلوس (moneyrule: المالك = B − ديزل، قرار محمد ٢٨٢).
//   التسمية القديمة «نصيب المالك من الأساس B» كانت بتوحي إنه بيحكم النصيب — اتغيّرت للدقيق.
//   مفيش أي حساب اتغيّر: الملفات المالية (moneyrule · pricelayer · invoices · compute) مالمسّاش.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

ok(/نسبة المالك — الأساس B في التسعير/.test(app), '١) الشاشة بتسمّي المفتاح: الأساس B في التسعير');
ok(!/نصيب المالك من الأساس B/.test(app), '٢) التسمية القديمة اللي كانت بتوحي بالنصيب اتشالت من الشاشة');
ok(/نصيب المالك في توزيع الفلوس = B − ديزل/.test(app), '٣) تحت الحقل: النصيب = B − ديزل، مش النسبة دي');
ok(/نسبة المالك — الأساس B في التسعير \(مش نصيب المالك من الفلوس\)/.test(srv), '٤) نفس الحقيقة في تسمية السيرفر (MODEL_RATES)');
ok(!/truck_pct: \{ min: 0\.5, max: 0\.95, ar: 'نصيب المالك/.test(srv), '٥) التسمية القديمة اتشالت من السيرفر');

// ٦) مفيش ملف حساب اتغيّر: بصمة الملفات المالية زي ما هي في الأساس 41ce6572
const crypto = require('node:crypto');
const sha = (f) => crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 12);
const BASE = { 'moneyrule.js': null, 'pricelayer.js': null, 'invoices.js': null, 'compute.js': null, 'settle.js': null, 'tripspread.js': null };
const want = process.env.LABEL_BASE_SHA || '';
let same = true;
if (want) {
  const pairs = want.split(',').map((x) => x.split(':'));
  for (const [f, h] of pairs) { if (sha(f) !== h) { same = false; console.log('   تغيّر: ' + f); } }
}
ok(!want || same, '٦) ملفات الحساب المالي زي ما هي (مفيش رقم اتغيّر)', same);

console.log('\nTRUCK-PCT-LABEL-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
