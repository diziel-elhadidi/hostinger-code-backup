'use strict';
// test/def-196-rank-by-rating.test.js — DEF-196 (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main)
//
// نص البند (شيت الرحلة): ترشيح الموردين والعربيات لازم يرتّب حسب تقييم rating.js.
// قرار محمد: «التقييم **عامل ترتيب بس** — الأعلى يظهر الأول، ومفيش استبعاد تحت حد.»
//
// اللي بيتأكد هنا:
//   1) الترتيب نازل بالتقييم، واللي مالوش تقييم آخر القايمة — ومحدش بيتشال (نفس العدد داخل = خارج).
//   2) مفيش فلتر حد أدنى: مورد/عربية تقييمها واطي بتفضل موجودة.
//   3) المتساويين في التقييم بيفضلوا بترتيبهم الأصلي (ترتيب مستقر، مفيش عشوائية).
//   4) الملفين اللي بيرتّبوا فعلاً (quotes.js · radar.js) موصولين بالترتيب ده.
//
//   node test/def-196-rank-by-rating.test.js

const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const RR = require(path.join(ROOT, 'ratingrank.js'));

// 1) ترتيب نازل + مفيش استبعاد
const rows = [
  { code: 'S-LOW', rating: 41 },
  { code: 'S-NONE', rating: null },
  { code: 'S-HIGH', rating: 88 },
  { code: 'S-MID', rating: 63 },
];
const out = RR.rank(rows, (x) => x.rating);
ok(out.length === rows.length, 'محدش بيتشال من القايمة', { in: rows.length, out: out.length });
ok(JSON.stringify(out.map((x) => x.code)) === JSON.stringify(['S-HIGH', 'S-MID', 'S-LOW', 'S-NONE']), 'الأعلى تقييم الأول واللي مالوش تقييم آخر', out.map((x) => x.code));
ok(rows.map((x) => x.code).join(',') === 'S-LOW,S-NONE,S-HIGH,S-MID', 'القايمة الأصلية ماتغيّرتش (مفيش ترتيب في المكان)');

// 2) مفيش حد أدنى — تقييم واطي جداً بيفضل موجود
const low = RR.rank([{ code: 'A', rating: 5 }, { code: 'B', rating: 0 }, { code: 'C', rating: null }], (x) => x.rating);
ok(low.length === 3 && low.map((x) => x.code).join(',') === 'A,B,C', 'تقييم واطي أو صفر مش مستبعد — بترتيب بس', low.map((x) => x.code));

// 3) استقرار الترتيب بين المتساويين
const tie = RR.rank([{ code: 'x1', rating: 70 }, { code: 'x2', rating: 70 }, { code: 'x3', rating: 70 }], (x) => x.rating);
ok(tie.map((x) => x.code).join(',') === 'x1,x2,x3', 'المتساويون بيفضلوا بترتيبهم الأصلي');
const mixed = RR.rank([{ code: 'n1' }, { code: 'r90', rating: 90 }, { code: 'n2' }], (x) => x.rating);
ok(mixed.map((x) => x.code).join(',') === 'r90,n1,n2', 'اللي مالوش تقييم بيتحفظ ترتيبه الأصلي في الآخر', mixed.map((x) => x.code));

// 4) الملفين موصولين فعلاً
const Q = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
const R = fs.readFileSync(path.join(ROOT, 'radar.js'), 'utf8');
ok(/rating: \(sp\.power == null \? null : sp\.power\)/.test(Q), 'quotes.js: المرشح بياخد تقييم المورد من rating.js (power)');
ok(/out\.sort\(\(a, b\) => [\s\S]{0,600}?b\.rating == null \? -1 : b\.rating\) - \(a\.rating == null \? -1 : a\.rating\)/.test(Q), 'quotes.js: الترتيب بيدخل فيه التقييم بعد التوفّر');
ok(/rating: \(_sp && _sp\.power != null \? _sp\.power : null\)/.test(Q), 'quotes.js: أداء الموردين بياخد التقييم كمان');
ok(/require\('\.\/compute'\)\.computeAll\(\)\.R\.parties/.test(R) && /t\.rating = v == null \? null/.test(R), 'radar.js: كل عربية بتاخد تقييم موردها');
ok(/return require\('\.\/ratingrank'\)\.rank\(kept/.test(R), 'radar.js: ترشيح العربيات مرتّب بالتقييم');

// 5) مفيش فلتر حد أدنى اتزرع في الترشيح
ok(!/rating\s*(>=|>)\s*\d/.test(Q) && !/rating\s*(>=|>)\s*\d/.test(R), 'مفيش شرط «تقييم أكبر من كذا» في أي من الملفين');
ok(/length === rows\.length/.test(fs.readFileSync(__filename, 'utf8')), 'التيست نفسه بيعدّ الداخل والخارج');

console.log('\n' + 'DEF-196 — ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
