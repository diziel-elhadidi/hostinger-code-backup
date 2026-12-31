'use strict';
// dueswatch.js (2026-12-10) — قايمة قصيرة للأوبريشن: تذاكر تحصيل مستحقة من غير ميعاد صرف محدد
// القاعدة (قرار Main 2026-12-10): الميعاد = «ميعاد الصرف» المكتوب، وإلا تاريخ التسليم + أيام السماح.
// إن غاب الاثنان فالتذكرة تظهر هنا حتى يضبط أحد الميعاد.
// قراءة فقط — لا كتابة على أموال من هذا الموديول. والتعديل من شاشة الطلب نفسها.
const D = require('./db');
const M = require('./meta');

// 2026-12-21: المعادلة اتنقلت لـduedate.js — نفس الحساب بيستخدمه تذكير السداد الآلي (payremind.js).
// الدالة dueOf هنا فضلت زي ما هي (نفس الاسم ونفس التصدير) وبتستدعي المصدر الواحد.
const { day, addDays, num, dueOf } = require('./duedate');

function allowed(u) {
  if (!u) return false;
  const role = String(u.role || '');
  if (role === 'admin' || role === 'executive') return true;
  if (role === 'operations') return true;   // الأوبريشن يرى القائمة (قراءة فقط) — تعديل الميعاد يحتاج صلاحية تعديل الطلب
  let list = [];
  try { list = (M.entities && M.entities.offers && M.entities.offers.update) || []; } catch (e) { list = []; }
  return list.includes(role);
}

// dueOf من duedate.js — الفرق الوحيد إن قايمة التحصيل بتقرأ أيام السماح من اسم عمود مختلف
function dueOfRow(o) {
  const r = dueOf({ pay_due_date: o.pay_due_date, delivery_date: o.delivery_date, credit_days: o.offer_credit_days, party_credit_days: o.party_credit_days });
  return r;
}

function rows() {
  let base = [];
  try {
    base = D.db.prepare(
      "SELECT b.id AS bol_id, b.bol_no, b.snapshot, o.code AS op_code, o.delivery_date, o.status AS op_status, " +
      "f.code AS offer_code, f.client, f.pay_due_date, f.credit_days AS offer_credit_days, f.credit_kind, " +
      "p.credit_days AS party_credit_days, p.name AS client_name " +
      "FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer " +
      "LEFT JOIN parties p ON p.code=f.client WHERE b.status='valid'" + D.noTest('bols', 'b') + " ORDER BY b.id DESC LIMIT 2000"
    ).all();
  } catch (e) { try { require('./procsafe').note('dueswatch_bols_read_failed', e); } catch (x) {} throw require('./moneyfail').moneyFail('dueswatch.js:39', e); }
  const out = [];
  for (const r of base) {
    let sn = {}; try { sn = JSON.parse(r.snapshot || '{}'); } catch (e) { sn = {}; }
    const total = num((sn.money || sn).client_prevat);
    if (!(total > 0)) continue;
    let paid = 0;
    try { paid = num(D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'").get(r.bol_id).s); } catch (e) { require('./moneyfail').throwMoney('dueswatch.js:46', e, { bol: r.bol_no, op: r.op_code }); }   // كان paid = 0: المتأخرات كانت تبان أكبر من حقيقتها
    const remaining = Math.round((total - paid) * 100) / 100;
    if (!(remaining > 0)) continue;
    const d = dueOfRow(r);
    if (d.due) continue;   // له ميعاد — وليس من عمل هذه القائمة
    out.push({
      bol_no: r.bol_no, op_code: r.op_code, offer_code: r.offer_code,
      client: r.client || '', client_name: r.client_name || '',
      remaining, total, paid,
      credit_kind: r.credit_kind || null,
      offer_credit_days: r.offer_credit_days == null ? null : num(r.offer_credit_days),
      party_credit_days: r.party_credit_days == null ? null : num(r.party_credit_days),
      delivered_on: day(r.delivery_date) || null,
      op_status: r.op_status || '',
      why: day(r.delivery_date) ? 'لا توجد أيام سماح على الطلب ولا على كارت العميل' : 'لم تُسلَّم الشحنة ولا يوجد موعد مكتوب'
    });
  }
  out.sort((a, b) => b.remaining - a.remaining);
  return out;
}

async function route(ctx) {
  const { req, res, p, method, u, send } = ctx;
  if (!p || p[0] !== 'dueswatch') return false;
  const forbid = ctx.forbid || ((m) => { const e = new Error(m || 'ممنوع'); e.status = 403; return e; });
  const nf = ctx.nf || ((m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; });
  if (!allowed(u)) throw forbid('هذه القائمة للحسابات والإدارة والمبيعات فقط');
  if (p[1] === 'missing' && !p[2] && method === 'GET') {
    const list = rows();
    const sum = list.reduce((z, r) => z + num(r.remaining), 0);
    return send(res, 200, { count: list.length, total: Math.round(sum * 100) / 100, rows: list }), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { route, rows, dueOf, allowed };
