'use strict';
// SETTINGS-KNOWN-GAP — ٨ مفاتيح ليها معالجة وتحقق في PUT /api/settings ومش في قايمة KNOWN.
//   الأثر: أي شاشة بتبعتهم بترجع ٤٠٠ «مفتاح إعداد غير معروف» والإعداد مايتحفظش أبدًا
//   (منهم driver_pct «أجرة السواق» وinsurance_mode وinsurance_reserve_pct — كلهم فلوس).
//   الفحص: (١) كل مفتاح بيتعالج في الهاندلر لازم يكون في KNOWN — حارس انحدار،
//          (٢) قايمة الـ٨ الحالية موجودة، (٣) مفيش مفتاح مكرر في KNOWN.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const i = src.indexOf('const KNOWN = ['), j = src.indexOf('];', i);
const seg = src.slice(i, j);
const known = [...seg.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
const a = src.indexOf("if (p[0] === 'settings' && method === 'PUT')");
const b = src.indexOf("\n  if (p[0] ===", a + 10);
const handled = [...new Set([...src.slice(a, b).matchAll(/if \(\s*'([a-z0-9_]+)' in b/g)].map((m) => m[1]))];

ok('١) الهاندلر اتلقى', handled.length > 40, handled.length + ' مفتاح');
const missing = handled.filter((k) => !known.includes(k));
ok('٢) كل مفتاح بيتعالج موجود في KNOWN', missing.length === 0, missing.join(',') || 'نضيف');

const eight = ['client_markup_pct', 'decree_907', 'diesel_commission_pct', 'driver_pct', 'insurance_fixed_amount', 'insurance_mode', 'insurance_reserve_pct', 'reftariff_market_date'];
const still = eight.filter((k) => !known.includes(k));
ok('٣) الـ٨ مفاتيح اتضافوا', still.length === 0, still.join(',') || 'كلهم موجودين');

const dup = known.filter((k, n) => known.indexOf(k) !== n);
ok('٤) مفيش مفتاح مكرر في KNOWN', dup.length === 0, dup.join(',') || 'نضيف');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exitCode = fail ? 1 : 0;
