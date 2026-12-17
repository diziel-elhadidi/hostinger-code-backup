'use strict';
// بند إضافي / خصم على الفاتورة بعد إنشائها: مبرر مكتوب + اعتماد مالي على قاعدة ٥٪ / ٥٠٬٠٠٠
require('./_harness').prepare('invoiceadj');
const D = require('../db');
const INV = require('../invoices');

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };

const mk = (body, u) => {
  const ctx = {
    req: { url: 'http://x/api/invoices/x' }, res: {}, method: 'POST', u,
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; },
    readBody: async () => body,
  };
  ctx.send = (res, code, obj) => { ctx.sent = { code, obj }; };
  return ctx;
};
const get = (u) => Object.assign(mk(null, u), { method: 'GET' });

async function callRoute(p, body, u) {
  const ctx = mk(body, u);
  try { await INV.route(Object.assign(ctx, { p })); return ctx.sent || { code: 200, obj: null }; }
  catch (e) { return { code: e.status || 500, obj: { error: e.message } }; }
}
async function callGet(p, u) {
  const ctx = get(u);
  try { await INV.route(Object.assign(ctx, { p })); return ctx.sent || { code: 200, obj: null }; }
  catch (e) { return { code: e.status || 500, obj: { error: e.message } }; }
}

const acc = { username: 'acc-adj', role: 'accountant', id: 901 };
const admin = { username: 'adm-adj', role: 'admin', id: 902 };
const ops = { username: 'ops-adj', role: 'operations', id: 903 };

const NO = 'INV-ADJ-0001';
const db = D.db;
db.prepare('DELETE FROM invoice_adjustments WHERE invoice_no=?').run(NO);
db.prepare('DELETE FROM invoice_lines WHERE invoice_no=?').run(NO);
db.prepare('DELETE FROM invoices WHERE invoice_no=?').run(NO);
db.prepare('INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,currency,subtotal,vat_rate,vat_amount,total,status,is_test,eta_status,vat_base,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(NO, 'P-ADJ', 'عميل اختبار', '2026-12-17', 'جنيه', 10000, 0.14, 1400, 11400, 'صادرة', 1, 'not_sent', 'total', 'acc-adj', new Date().toISOString());
db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)').run(NO, 1, 'نولون النقل', 1, 'نقلة', 10000, 10000);

(async () => {
  // ١) من غير مبرر → مرفوض
  let r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'خصم', amount: 100, reason: 'تخفيض' }, acc);
  ok(r.code === 400, 'تعديل من غير مبرر مكتوب بيترفض', r);

  // ٢) نوع غلط → مرفوض
  r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'هدية', amount: 100, reason: 'مبرر واضح للتجربة' }, acc);
  ok(r.code === 400, 'نوع مش «خصم» ولا «بند إضافي» بيترفض', r);

  // ٣) مبلغ صفر → مرفوض
  r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'خصم', amount: 0, reason: 'مبرر واضح للتجربة' }, acc);
  ok(r.code === 400, 'مبلغ صفر بيترفض', r);

  // ٤) خصم صغير (١.٧٥٪) → بيتنفذ فورًا بسطر صريح
  r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'خصم', amount: 200, reason: 'خصم اتفاق جانبي على النقلة' }, acc);
  let inv = db.prepare('SELECT subtotal,vat_amount,total FROM invoices WHERE invoice_no=?').get(NO);
  const lines = db.prepare('SELECT line_no,description,line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(NO);
  ok(r.code === 200 && r.obj && r.obj.status === 'منفذ' && r.obj.needs_approval === false, 'خصم تحت الحد بيتنفذ فورًا', r);
  ok(Math.abs(inv.total - 11172) < 0.01 && Math.abs(inv.subtotal - 9800) < 0.01, 'الإجمالي والوعاء اتحسبوا من جديد بعد الخصم (9800 + ١٤٪ = 11172)', inv);
  ok(lines.length === 2 && Math.abs(lines[1].line_total + 200) < 0.01 && /خصم/.test(lines[1].description), 'الخصم بقى سطر صريح بالسالب على الفاتورة', lines);

  // ٥) بند إضافي ٦٠٠ (٥.٣٧٪ من الإجمالي) → معلق، والفاتورة ما اتغيّرتش
  const before = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
  r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'بند إضافي', amount: 600, reason: 'انتظار ساعات إضافية على التفريغ' }, acc);
  const adjId = r.obj && r.obj.id;
  const stillSame = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
  ok(r.code === 200 && r.obj.needs_approval === true && r.obj.status === 'معلق', 'بند إضافي فوق ٥٪ بيروح «معلق»', r);
  ok(Math.abs(stillSame - before) < 0.01, 'الفاتورة ما اتغيّرتش قبل الاعتماد', { before, stillSame });

  // ٦) صاحب الطلب يعتمد طلبه → مرفوض (أربع عيون)
  r = await callRoute(['invoices', NO, 'adjustments', String(adjId), 'decide'], { action: 'اعتماد' }, acc);
  ok(r.code === 403, 'اللي طلب التعديل مش بيعتمده بنفسه', r);

  // ٧) دور مش مالي (operations) → مرفوض
  r = await callRoute(['invoices', NO, 'adjustments', String(adjId), 'decide'], { action: 'اعتماد' }, ops);
  ok(r.code === 403, 'الاعتماد المالي مش لأي دور — operations اترفض', r);

  // ٨) محاسب تاني يعتمد → بيتنفذ
  r = await callRoute(['invoices', NO, 'adjustments', String(adjId), 'decide'], { action: 'اعتماد', note: 'متفق عليه مع العميل' }, admin);
  inv = db.prepare('SELECT subtotal,vat_amount,total FROM invoices WHERE invoice_no=?').get(NO);
  ok(r.code === 200 && r.obj.status === 'معتمد', 'اعتماد من مستخدم تاني نافذ', r);
  ok(Math.abs(inv.subtotal - 10400) < 0.01 && Math.abs(inv.total - 11856) < 0.01, 'البند الإضافي اتطبق على الوعاء والإجمالي (10400 + ١٤٪ = 11856)', inv);

  // ٩) خصم ٦٠٬٠٠٠ فوق الخمسين ألف → معلق
  r = await callRoute(['invoices', NO, 'adjustments'], { kind: 'بند إضافي', amount: 60000, reason: 'بند كبير للتأكد من حد الخمسين ألف' }, acc);
  ok(r.code === 200 && r.obj.needs_approval === true, 'أي تعديل ≥ ٥٠٬٠٠٠ جنيه بيتحوّل معلق مهما كانت النسبة', r);
  const bigId = r.obj && r.obj.id;

  // ١٠) الرفض ما بيغيّرش الفاتورة
  const beforeRej = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
  r = await callRoute(['invoices', NO, 'adjustments', String(bigId), 'decide'], { action: 'رفض', note: 'مرفوض — مش متفق عليه' }, admin);
  const afterRej = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
  ok(r.code === 200 && r.obj.status === 'مرفوض' && Math.abs(afterRej - beforeRej) < 0.01, 'الرفض بيسيب الفاتورة زي ما هي', { r, beforeRej, afterRej });

  // ١١) القائمة والسجل
  const g = await callGet(['invoices', NO, 'adjustments'], acc);
  ok(g.code === 200 && Array.isArray(g.obj.rows) && g.obj.rows.length === 3 && g.obj.thresholds.pct === 5 && g.obj.thresholds.amt === 50000, 'سجل التعديلات بيرجّع الصفوف والحدود', g.obj && { n: g.obj.rows && g.obj.rows.length, t: g.obj.thresholds });
  const gd = await callGet(['invoices', NO], acc);
  ok(gd.code === 200 && Array.isArray(gd.obj.adjustments) && gd.obj.adjustments.length === 3, 'تفاصيل الفاتورة فيها سجل التعديلات', gd.obj && gd.obj.adjustments && gd.obj.adjustments.length);
  const pend = await callGet(['invoices', 'adjustments', 'pending'], admin);
  ok(pend.code === 200 && Array.isArray(pend.obj.rows) && pend.obj.can_approve === true, 'قايمة المعلّق للاعتماد المالي شغالة', pend.obj && { n: pend.obj.rows && pend.obj.rows.length });

  // ١٢) مفيش تعديل تلقائي: حساب المسافة على النقلة مش بيلمس أي فاتورة
  const invBefore = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
  const opRow = db.prepare("SELECT code FROM operations LIMIT 1").get();
  if (opRow) {
    const PL = require('../places');
    const ctx = mk({ op: opRow.code }, admin);
    try { await PL.route(Object.assign(ctx, { p: ['places', 'road-distance'] })); } catch (e) {}
    const invAfter = db.prepare('SELECT total FROM invoices WHERE invoice_no=?').get(NO).total;
    ok(Math.abs(invAfter - invBefore) < 0.01, 'حساب مسافة النقلة ما بيلمسش أي فاتورة', { invBefore, invAfter });
  }

  console.log(fails ? 'FAILED ' + fails : 'OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
