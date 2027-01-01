'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// حالات السداد والحجب — على الـAPI الحقيقي في collect.js: status · guard · supplierPayBlock.
// 2026-12-22 (أمر main): النسخة القديمة كانت مكتوبة على API مش موجود
// (statusOf/stageOf/creditCheck) فكانت بتكراش في السطر ١٨، والـ٢٩ فحص اللي بعده
// ما كانوا بيتنفذوا أصلًا. القاعدة هنا: أي دالة ناقصة = ✗ مش كراش.
//   node test/collect-1219.test.js
// ============================================================================
let fails = 0, checks = 0;
const ok = (c, l, x) => {
  checks++;
  if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); }
  else console.log('✓ ' + l);
};
// بينادي دالة لو موجودة؛ الناقص بيرجع علامة مش استثناء
const call = (fn, ...a) => {
  if (typeof fn !== 'function') return { __missing: true };
  try { return fn(...a); } catch (e) { return { __threw: String((e && e.message) || e), __status: (e && e.status) || 0 }; }
};
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const C = require('../collect');
const D = require('../db');
const SRC = R('collect.js'), SRV = R('server.js'), PORTAL = R('portal.js');

// ---- ١) بند ٢: صرف المورد قبل إثبات التسليم ----
ok(typeof C.supplierPayBlock === 'function', 'collect.js بيصدّر supplierPayBlock');
const b0 = call(C.supplierPayBlock, { code: 'OP-1', _pod: 0 });
ok(b0.blocked === true, 'نقلة من غير إثبات تسليم: الصرف ممنوع', JSON.stringify(b0));
ok(/قبل رفع إثبات التسليم/.test(String(b0.why || '')), 'رسالة المنع بتقول السبب', String(b0.why || ''));
ok(call(C.supplierPayBlock, { code: 'OP-1', _pod: 2 }).blocked === false, 'نقلة عليها إثبات تسليم: الصرف مسموح');
ok(call(C.supplierPayBlock, null).blocked === false, 'مفيش كائن نقلة: مفيش حجب');
// 2026-12-25 (SUPPLIER-PREPOD-FAILOPEN): الاستدعاء المباشر بقى عبر prepodgate.check اللي بينادي
// collect.supplierPayBlock جوه try/catch بترجّع blocked:true لو الفحص رمى (fail-closed).
// التصريح مقصود: البوابة اتغيّرت عشان تبقى مقفولة عند العطل، ومكان الفحص في collect زي ما هو.
const _gateWired = /require\('\.\/prepodgate'\)\.check\(/.test(SRV) && /require\('\.\/collect'\)\.supplierPayBlock/.test(require('node:fs').readFileSync(require('node:path').join(__dirname,'..','prepodgate.js'),'utf8'));
ok(_gateWired, 'server.js بينادي بوابة الصرف (prepodgate → collect.supplierPayBlock) على مسار الدفتر');
ok(/spay_prepod_override/.test(SRV) && /supplier_prepod_override/.test(SRV), 'الاستثناء بسبب مكتوب ومسجّل في التدقيق');

// ---- ٢) حارس إيقاف العميل (بند ٥) ----
ok(typeof C.guard === 'function', 'collect.js بيصدّر guard');
ok(typeof C.status === 'function', 'collect.js بيصدّر status');
// ٢٥ ديسمبر: الراوت بينادي الغلاف guardOrThrow (بيحوّل الرفض لخطأ 400/409) — التيست كان بيثبّت الاسم القديم guard
// فبقى بيفشل على إعادة تسمية مش على سلوك. بنقبل الاتنين.
ok(/EXT_COLLECT\.(guard|guardOrThrow)\(/.test(SRV), 'server.js بينادي حارس التحصيل عند فتح عملية جديدة');
ok(/EXT_COLLECT\.(guard|guardOrThrow)\(String\(of_\.client/.test(SRV), 'الحارس متنادي على كود العميل نفسه');
ok(!/blockReason/.test(PORTAL), 'portal.js ما بيستخدمش الـAPI القديم blockReason');


// إدخال صف بيغطّي أي عمود NOT NULL مالوش default — عشان يشتغل على المخطط الحقيقي (548 جدول)
// وعلى مخطط db.js الفاضي (82) اللي فيه جداول بأعمدة أقل.
const insertRow = (table, values) => {
  const info = D.db.prepare('PRAGMA table_info("' + table + '")').all();
  const cols = [], ph = [], vals = [];
  for (const c of info) {
    if (Object.prototype.hasOwnProperty.call(values, c.name)) { cols.push(c.name); ph.push('?'); vals.push(values[c.name]); continue; }
    if (Number(c.notnull) === 1 && (c.dflt_value === null || c.dflt_value === undefined)) {
      const t = String(c.type || '').toUpperCase();
      cols.push(c.name); ph.push('?');
      vals.push(/INT|REAL|NUM/.test(t) ? 0 : (/(_at|date|_on)$/i.test(c.name) ? new Date().toISOString() : ''));
    }
  }
  D.db.prepare('INSERT INTO "' + table + '"(' + cols.join(',') + ') VALUES(' + ph.join(',') + ')').run(...vals);
};

// تهيئة عميل متأخر في قاعدة التدريب
let seeded = true;
try {
  D.db.exec("CREATE TABLE IF NOT EXISTS invoices(invoice_no TEXT, party_code TEXT, party_name TEXT, issue_date TEXT, due_date TEXT, total REAL, status TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS invoice_payments(invoice_no TEXT, amount REAL, voided_at TEXT)");
  const back = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  insertRow('invoices', { invoice_no: 'INV-T1', party_code: 'CD-T1', party_name: 'عميل تدريب', issue_date: back, due_date: back, total: 5000, status: 'صادرة' });
  D.setSetting('collect', Object.assign({}, C.cfg(), { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 0 }));
} catch (e) { seeded = false; ok(false, 'تهيئة عميل متأخر في قاعدة التدريب', String((e && e.message) || e)); }
if (seeded) {
  const st = call(C.status);
  ok(Array.isArray(st.clients), 'status() بيرجّع قائمة عملاء');
  const me = (st.clients || []).find((x) => x.party === 'CD-T1');
  ok(!!me, 'العميل المتأخر ظاهر في status()');
  ok(!!me && me.suspended === true, 'متأخر ٦٠ يوم اتعلّم موقوف');
  ok(!!me && me.overdue > 0, 'المتأخر محسوب من المبالغ', me && me.overdue);

  const gStaff = call(C.guard, 'CD-T1', { username: 'staff1', role: 'sales' }, {});
  ok(!!gStaff.__threw && /موقوفة/.test(String(gStaff.__threw)), 'دور مش مسؤول مالي: الحارس بيرمي منع', JSON.stringify(gStaff));
  const gBoss = call(C.guard, 'CD-T1', { username: 'boss1', role: 'admin' }, { service_stop_override: 'استثناء إداري' });
  ok(gBoss.ok === true && gBoss.override === true, 'المسؤول المالي: override بسبب مكتوب', JSON.stringify(gBoss));
  const gBossNoWhy = call(C.guard, 'CD-T1', { username: 'boss1', role: 'admin' }, {});
  ok(!!gBossNoWhy.__threw, 'المسؤول المالي من غير سبب: ممنوع برضه');
  const gOther = call(C.guard, 'CD-OTHER', { username: 'staff1', role: 'sales' }, {});
  ok(gOther.ok === true, 'عميل مش متأخر: مفيش حجب');

  try { D.setSetting('collect', Object.assign({}, C.cfg(), { service_stop_mode: 'off' })); } catch (e) { ok(false, 'ضبط الوضع off', String((e && e.message) || e)); }
  ok(call(C.guard, 'CD-T1', { username: 'staff1', role: 'sales' }, {}).ok === true, 'الوضع off: الحارس مفتوح');
}

// ---- ٣) الحصيلة ----
console.log(fails ? `\nFAILED (${fails} of ${checks})` : `\nALL OK (${checks})`);
if (checks === 0) { console.log('✗ لم يُشغَّل أي فحص'); process.exit(1); }
process.exit(fails ? 1 : 0);
