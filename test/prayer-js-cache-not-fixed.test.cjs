'use strict';
// ============================================================================
// test/prayer-js-cache-not-fixed.test.cjs — PRAYER-JS-CACHE-NOT-FIXED + TWOFA-JS-HTCACHE-RULE-DEAD
//   العيب (مقيس على برود ٢٥ ديسمبر): /prayer.js و /twofa.js بيرجّعوا
//   cache-control: public, max-age=604800 رغم إن Node بيحط no-cache — لأن سيرفر الويب بيخدم
//   أي ملف تحت public/ من الديسك قبل Node.
//   الإصلاح: dc6d633 — الملفين اتنقلوا لـtemplates/ وبيتخدموا من Node بـno-cache.
//   الدليل: على 9e7f809b بيفشل، على dc6d633 بيعدي.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

for (const f of ['prayer.js', 'twofa.js']) {
  ok(fs.existsSync(path.join(ROOT, 'templates', f)), 'PRAYER/TWOFA-CACHE: ' + f + ' موجود في templates/ (بره الجذر الاستاتيكي)', null);
  ok(!fs.existsSync(path.join(ROOT, 'public', f)), 'PRAYER/TWOFA-CACHE: ' + f + ' مش موجود في public/ (مفيش ملف بيسبق Node)', null);
}

const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/'\/prayer\.js':\s*'prayer\.js'/.test(SRV) && /'\/twofa\.js':\s*'twofa\.js'/.test(SRV), 'PRAYER/TWOFA-CACHE: السيرفر بيربط المسارين بالملفات في templates', null);
ok(/Cache-Control':\s*'no-cache, must-revalidate, max-age=0'/.test(SRV), 'PRAYER/TWOFA-CACHE: الرد بيتحط عليه no-cache صريح', null);
ok(/path\.join\(__dirname, 'templates', _NC\)/.test(SRV), 'PRAYER/TWOFA-CACHE: القراءة من templates مش من public', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
