'use strict';
// ============================================================================
// test/dz-today.test.js — «النهاردة» = يوم القاهرة، مش يوم السيرفر (UTC)
//   الساعة ٠٠:٣٠ القاهرة لازم ترجّع نفس اليوم، و٢٣:٣٠ كذلك — في السيرفر وفي الواجهة.
//   node test/dz-today.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');

// ---------- ١) dzday (السيرفر) ----------
const dz = require('../dzday');
ok(dz.today('2026-12-17T22:30:00Z') === '2026-12-18', '٠٠:٣٠ القاهرة = يوم ١٨ (UTC لسه ١٧)', dz.today('2026-12-17T22:30:00Z'));
ok(dz.today('2026-12-18T21:30:00Z') === '2026-12-18', '٢٣:٣٠ القاهرة = نفس اليوم ١٨', dz.today('2026-12-18T21:30:00Z'));
ok(dz.today('2026-07-15T21:30:00Z') === '2026-07-16', 'الصيف: ٢٣:٣٠ القاهرة (UTC+3) = ١٦ يوليو', dz.today('2026-07-15T21:30:00Z'));
ok(dz.addDays('2026-12-31', 1) === '2027-01-01', 'addDays بيتعامل مع آخر السنة');

// ---------- ٢) مواضع السيرفر ----------
const serverFiles = ['bol.js','termsstamp.js','portal.js','invites.js','landing-rfq.js','email.js','site.js','contractgate.js','deptplan.js','docs/build.js','assist.js','server.js'];   // 2026-12-21: اتشال app.js — كان بيدوّر على app.js في الجذر وهو مش موجود (الواجهة بتتفحص تحت في القسم التالت بـdzToday)
const raw = /new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/;
const offenders = [];
for (const f of serverFiles) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  // سطور الاحتياطي جوه دالة بتستخدم Intl القاهرة أصلًا مش مشكلة
  const bad = s.split('\n').some((ln) => raw.test(ln) && !/Intl/.test(ln));
  if (bad) offenders.push(f);
  ok(/dzday/.test(s), f + ' بيستخدم dzday', '');
}
ok(offenders.length === 0, 'مفيش موضع سيرفر لسه بياخد «النهاردة» من UTC', offenders.join(' · '));
const bol = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
ok(/addDays\(require\('\.\/dzday'\)\.today\(\), bolValidDays\(\)\)/.test(bol), 'صلاحية البوليصة = يوم القاهرة + المدة');
const ts = fs.readFileSync(path.join(ROOT, 'termsstamp.js'), 'utf8');
ok(/dzday'\)\.today\(\)/.test(ts), 'ختم الشروط بتاريخ يوم القاهرة');
const site = fs.readFileSync(path.join(ROOT, 'site.js'), 'utf8');
ok(/addDays\(require\('\.\/dzday'\)\.today\(\), -29\)/.test(site), 'site.js: الحساب اليدوي (+٢ ساعة −٢٩ يوم) اتشال');

// ---------- ٣) الواجهة ----------
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/function dzToday\(when\)/.test(app) && /Africa\/Cairo/.test(app), 'public/app.js فيها dzToday بيوم القاهرة');
const line = app.split('\n').find((ln) => ln.trim().startsWith('function dzToday('));
ok(!!line, 'دالة dzToday اتقرأت من الملف');
if (line) {
  const dzToday = eval('(' + line.trim().replace(/;\s*$/, '') + ')');
  ok(dzToday('2026-12-17T22:30:00Z') === '2026-12-18', 'الواجهة: ٠٠:٣٠ القاهرة = ١٨', dzToday('2026-12-17T22:30:00Z'));
  ok(dzToday('2026-12-18T21:30:00Z') === '2026-12-18', 'الواجهة: ٢٣:٣٠ القاهرة = ١٨', dzToday('2026-12-18T21:30:00Z'));
}
const uiRaw = [];
for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((x) => x.endsWith('.js'))) {
  const s = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8');
  if (/new Date\(\)\.toISOString\(\)\.slice\(0, 10\)/.test(s) && !/dzToday/.test(s)) uiRaw.push(f);
}
ok(uiRaw.length === 0, 'مفيش صفحة واجهة لسه بتحسب النهاردة بـUTC', uiRaw.join(' · '));

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
