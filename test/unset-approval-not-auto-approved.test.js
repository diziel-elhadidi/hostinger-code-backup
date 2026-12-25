'use strict';
// ============================================================================
// UNSET-APPROVAL-DEFAULTS-TO-APPROVED — بند من الموانع (صف ٨٩٥ في القايمة الرئيسية)
//   الادعاء: سجل مفيهوش approval بيتعامل «معتمد» تلقائيًا ⇒ مستحقاته تتحسب بلا موافقة بشر.
//   قرار محمد الموثّق (approvalstate.js:4): الفاضي = «معتمد» **للسجلات القديمة** اللي سبقت نظام
//   الموافقات، والجديد لازم يتكتب عليه الحالة وقت الإنشاء (approve.js stampNew من prepare()).
//   العيب الحقيقي: مسارات إنشاء بتعدي prepare() وبتعمل D.insert مباشرة من غير approval،
//   فالسجل الجديد بيبقى «فاضي» ⇒ يتعامل معتمد ⇒ فلوس تستحق بلا موافقة.
//   الإصلاح: كل مسار إنشاء بيكتب approval وقت الإنشاء. القاعدة القديمة نفسها **متغيّرتش**
//   (القديم الفاضي لسه معتمد — عشان مايقلبش أرقام تاريخية)، اللي اتغيّر إن الجديد مابقاش فاضي.
//   node test/unset-approval-not-auto-approved.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ---------- ١) مفيش مسار إنشاء بيسيب approval فاضي ----------
const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const bad = [];
for (const f of files) {
  if (/^seed-/.test(f)) continue;   // سكربتات زرع تيست، مش مسار إنتاج
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');   // من غير سطور التعليقات
  const re = /D\.insert\('(offers|operations)',\s*\{/g;   // الكائن المكتوب في المكان — المتغيّر (out/row) بيكتبه prepare/stampNew
  let m;
  while ((m = re.exec(src))) {
    const win = src.slice(m.index, m.index + 900);
    const end = win.indexOf('}, ');
    const body = end >= 0 ? win.slice(0, end) : win;
    if (!/approval/.test(body)) bad.push(f + ' → ' + String(src.slice(m.index, m.index + 80)).replace(/\n/g, ' '));
  }
}
ok(bad.length === 0, 'UNSET-APPROVAL: كل D.insert لعرض/نقلة بيكتب approval وقت الإنشاء', bad.slice(0, 6).join(' | '));

// ---------- ٢) الحالة المكتوبة «بانتظار الموافقة» = مش مستحقة ----------
const AS = require('../approvalstate');
ok(AS.dueOf({ approval: 'بانتظار الموافقة', status: 'جاري التنفيذ' }) === false, 'UNSET-APPROVAL: «بانتظار الموافقة» مش مستحقة (مفيش فلوس قبل الموافقة)');
ok(AS.dueOf({ approval: 'مرفوض', status: 'جاري التنفيذ' }) === false, 'UNSET-APPROVAL: «مرفوض» مش مستحق');
ok(AS.dueOf({ approval: 'معتمد', status: 'جاري التنفيذ' }) === true, 'UNSET-APPROVAL: «معتمد» مستحق');
ok(AS.dueOf({ approval: 'معتمد', status: 'ملغاة' }) === false, 'UNSET-APPROVAL: المعتمد الملغى مش مستحق');
ok(AS.normalize({}) === 'معتمد', 'UNSET-APPROVAL: قاعدة محمد للسجلات القديمة زي ما هي (الفاضي = معتمد) — ماتغيّرتش');

// ---------- ٣) المسارات اللي كانت بتسيب الحقل فاضي بقت بتكتبه ----------
const check = (f, label) => {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  ok(/approval: 'بانتظار الموافقة'/.test(src), 'UNSET-APPROVAL: ' + label + ' (' + f + ') بيكتب approval');
};
check('portal.js', 'طلب من عقد العميل');
check('reqquote.js', 'تحويل عرض سعر لطلب');
check('loadboard.js', 'طلب من لوحة الأحمال');
check('tenders.js', 'طلبات المناقصة');
check('transportplans.js', 'طلب من خطة نقل');
check('public-api.js', 'طلب ونقلة من الـAPI');

console.log('\n' + (fails ? '✗ فشل ' + fails : 'UNSET-APPROVAL-DEFAULTS-TO-APPROVED: كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
