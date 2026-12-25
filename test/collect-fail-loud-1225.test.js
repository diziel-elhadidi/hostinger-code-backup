'use strict';
// ============================================================================
// COLLECT-FAIL-LOUD-1225 — فشل قراءة التحصيل مايبقاش «محدش دفع»
//
//   قبل الفرع ده:
//     opCollected()  : catch فاضي -> خريطة فاضية -> كل نقلة «متخصصش» صفر في السكوت
//     status()       : catch فاضي حول الأقساط -> القسط المتأخر يسقط من مديونية العميل بصمت
//                      (وحارس إيقاف الخدمة يعدّي عميل متأخر)
//   بعد الفرع: نفس قاعدة باقي القراءات في collect.js — unavailable(): خطأ حقيقي = ٤٠٩ صريح،
//   وجدول مش موجود = تخطّي معلَّم (skip) مش خطأ.
//
//   بيفشل على الأب df144659 (بيرجّع صفر بدل ما يرمي) ويعدّي على instinct/journal-audit-1225.
//   node test/collect-fail-loud-1225.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const C = require(path.join(ROOT, 'collect'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const OP = { code: 'OP-1', client: 'CL-1', client_name: 'عميل تجريبي', delivery_date: '2026-12-10', start_date: '2026-12-10', c_cur: 'جنيه', qty_plan: 1, c_rate: 1000, status: 'تم التسليم' };

function fake(ledgerErr, invErr) {
  return {
    getSettings: () => ({ collect: { service_stop_mode: 'warn', service_stop_days: 30, service_stop_min_amount: 0 } }),
    setSetting: () => { },
    noTest: () => '',
    db: {
      prepare(sql) {
        const s = String(sql);
        if (/FROM ledger l/.test(s)) { if (ledgerErr) throw ledgerErr; return { all: () => [] }; }
        if (/FROM operations o/.test(s)) return { all: () => [OP] };
        if (/FROM invoices WHERE COALESCE\(status/.test(s)) { if (invErr) throw invErr; return { all: () => [] }; }
        if (/FROM invoices i WHERE/.test(s)) return { all: () => [{ invoice_no: 'INV-1', party_code: 'CL-1', party_name: 'عميل تجريبي', issue_date: '2026-11-01', due_date: '2026-11-30', total: 5000, paid: 0 }] };
        return { all: () => [], get: () => null };   // أي استعلام تاني في الملف بيرجع فاضي (الفحص مش عنه)
      }
    }
  };
}
const boom = (m) => { const e = new Error(m || 'disk I/O error'); return e; };

// ---------- ١) فشل حقيقي في قراءة التحصيل: ٤٠٩ صريح مش صفر ----------
{
  C.setDb(fake(boom('disk I/O error')));
  let err = null, out = null;
  try { out = C.ops('2026-12'); } catch (e) { err = e; }
  ok(!!err, '١) فشل قراءة التحصيل بيرمي — مش بيرجّع نقلة «مدفوع صفر» في السكوت', out ? ('returned ' + out.length + ' rows') : 'no throw');
  ok(err && err.status === 409, '١) الحالة ٤٠٩ (نفس قاعدة باقي قراءات الملف)', err && err.status);
  ok(err && err.code === 'COLLECT_UNAVAILABLE', '١) الكود COLLECT_UNAVAILABLE', err && err.code);
  ok(err && err.where === 'opCollected.ledger', '١) المكان متسجل: opCollected.ledger (نفس الاسم المستخدم في الكود وفي money-catches-1223)', err && err.where);
}

// ---------- ٢) جدول مش موجود = تخطّي معلَّم، مش خطأ (القاعدة القديمة ما اتكسرتش) ----------
{
  C.setDb(fake(boom('no such table: ledger')));
  let err = null, out = null;
  try { out = C.ops('2026-12'); } catch (e) { err = e; }
  ok(!err && out && Array.isArray(out.rows), '٢) جدول مش موجود -> النقلات بترجع عادي', err ? err.message : JSON.stringify(out && out.totals));
  ok(!err && Array.isArray(C.skippedReads()) && C.skippedReads().some((s) => s.where === 'opCollected.ledger'), '٢) والتخطّي متسجل في skippedReads', JSON.stringify(C.skippedReads()));
}

// ---------- ٣) الأقساط: فشل قراءتها مايسقّطش التأخير من مديونية العميل ----------
{
  const dpPath = require.resolve(path.join(ROOT, 'debtplans'));
  const saved = require.cache[dpPath];
  require.cache[dpPath] = { id: dpPath, filename: dpPath, loaded: true, exports: { overdueOf: () => { throw boom('debt read failed'); } } };
  C.setDb(fake(null));
  let err = null, out = null;
  try { out = C.status('CL-1'); } catch (e) { err = e; }
  require.cache[dpPath] = saved;
  ok(!!err, '٣) فشل قراءة الأقساط بيرمي — مش بيرجّع عميل متأخر كأنه نضيف', out ? JSON.stringify(out.totals) : 'no throw');
  ok(err && err.status === 409 && err.where === 'status.installments', '٣) ٤٠٩ والمكان status.installments', err && (err.status + ' ' + err.where));
}

// ---------- ٤) الضابط الموجب: القراءة السليمة لسه شغالة ----------
{
  const dpPath = require.resolve(path.join(ROOT, 'debtplans'));
  const saved = require.cache[dpPath];
  require.cache[dpPath] = { id: dpPath, filename: dpPath, loaded: true, exports: { overdueOf: () => ({ amount: 300 }) } };
  C.setDb(fake(null));
  let err = null, out = null;
  try { out = C.status('CL-1'); } catch (e) { err = e; }
  require.cache[dpPath] = saved;
  ok(!err && out && out.clients && out.clients.length === 1, '٤) قراءة سليمة -> عميل واحد في المديونيات', err ? err.message : JSON.stringify(out && out.totals));
  ok(!err && out && out.clients[0].installments_overdue === 300 && out.clients[0].overdue === 5300, '٤) القسط المتأخر داخل في المديونية (٥٠٠٠ فاتورة + ٣٠٠ قسط)', out && out.clients && JSON.stringify(out.clients[0]));
}

// ---------- ٥) فشل قراءة فواتير النقلات: ٤٠٩ مش «كل النقلات مش مفوترة» ----------
{
  C.setDb(fake(null, boom('invoices read failed')));
  let err = null, out = null;
  try { out = C.ops('2026-12'); } catch (e) { err = e; }
  ok(!!err, '٥) فشل قراءة فواتير النقلات بيرمي — مش invTotal=صفر في السكوت', out ? JSON.stringify(out.totals) : 'no throw');
  ok(err && err.status === 409 && err.where === 'ops.invoices', '٥) ٤٠٩ والمكان ops.invoices', err && (err.status + ' ' + err.where));
  C.setDb(fake(null, boom('no such table: invoices')));
  let e2 = null, o2 = null;
  try { o2 = C.ops('2026-12'); } catch (e) { e2 = e; }
  ok(!e2 && o2 && Array.isArray(o2.rows), '٥) جدول مش موجود -> النقلات بترجع عادي (تخطّي معلَّم)', e2 ? e2.message : JSON.stringify(o2 && o2.totals));
}

console.log(fails ? ('\nFAILED: ' + fails) : '\nOK COLLECT-FAIL-LOUD-1225');
process.exit(fails ? 1 : 0);
