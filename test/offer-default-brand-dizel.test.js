'use strict';
// ============================================================================
// test/offer-default-brand-dizel.test.js — OFFER-DEFAULT-BRAND-DIZEL (١ يناير ٢٠٢٧)
// البند: الافتراضي لعرض السعر الجديد في الشاشة كان brand SNT (public/app.js:8398)،
//   ولابل «نص الخطاب» كان مكتوب فيه (SNT). المطلوب: الافتراضي «ديزل».
//   القيم المتخزنة في العروض القديمة (salesquotes-seed.js) مالمستهاش — دي بيانات.
//   node test/offer-default-brand-dizel.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SEED = fs.readFileSync(path.join(ROOT, 'salesquotes-seed.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('X ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 120) : '')); } else { pass++; console.log('OK ' + l); } };

ok(!/brand: 'SNT'/.test(APP), 'مفيش افتراضي SNT لعرض جديد');
ok(/const q = q0 \|\| \{ brand: 'ديزل'/.test(APP), 'الافتراضي بقى «ديزل»');
ok(!/fld\('نص الخطاب[^']*SNT/.test(APP), 'لابل «نص الخطاب» مش فيه SNT');
ok(/SNT-Q-2026-1019/.test(SEED), 'القيم المتخزنة القديمة زي ما هي (مالمستهاش)');
console.log('\n' + pass + ' OK / ' + fail + ' X');
process.exit(fail ? 1 : 0);
