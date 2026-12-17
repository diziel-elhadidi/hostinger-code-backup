'use strict';
// dueswatch.js (2026-12-10) — قايمة قصيرة للأوبريشن: تذاكر تحصيل مستحقة من غير ميعاد صرف محدد
// القاعدة (قرار Main 2026-12-10): الميعاد = «ميعاد الصرف» المكتوب، وإلا تاريخ التسليم + أيام السماح.
// لو الاتنين مش موجودين، التذكرة تظهر هنا لحد ما حد يظبط الميعاد.
// قراءة فقط — مفيش أي كتابة على فلوس من الموديول ده. التعديل من شاشة الطلب نفسها.
const D = require('./db');
const M = require('./meta');

const day = (v) => { const s = v ? String(v).slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
const addDays = (iso, n) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + Number(n)); return t.toISOString().slice(0, 10); };
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

function allowed(u) {
  if (!u) return false;
  const role = String(u.role || '');
  if (role === 'admin' || role === 'executive') return true;
  if (role === 'operations') return true;   // الأوبريشن يشوف القايمة (قراءة بس) — تعديل الميعاد محتاج صلاحية تعديل الطلب
  let list = [];
  try { list = (M.entities && M.entities.offers && M.entities.offers.update) || []; } catch (e) { list = []; }
  return list.includes(role);
}

function dueOf(o) {
  const manual = day(o.pay_due_date);
  if (manual) return { due: manual, src: 'manual' };
  const dd = day(o.delivery_date);
  const cd = num(o.offer_credit_days) || num(o.party_credit_days);
  if (dd && cd > 0) return { due: addDays(dd, cd), src: 'auto' };
  return { due: null, src: 'none' };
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
  } catch (e) { return []; }
  const out = [];
  for (const r of base) {
    let sn = {}; try { sn = JSON.parse(r.snapshot || '{}'); } catch (e) { sn = {}; }
    const total = num((sn.money || sn).client_prevat);
    if (!(total > 0)) continue;
    let paid = 0;
    try { paid = num(D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'").get(r.bol_id).s); } catch (e) { paid = 0; }
    const remaining = Math.round((total - paid) * 100) / 100;
    if (!(remaining > 0)) continue;
    const d = dueOf(r);
    if (d.due) continue;   // عنده ميعاد — مش من شغل القايمة دي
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
