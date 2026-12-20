'use strict';
// noproof.js — UJ-LOAD-36: تقرير النقلات المقفولة بلا إثبات تسليم.
// «مقفولة» = النقلة خلصت ماليًا (_fin) — و«إثبات» = إثبات تسليم (POD) مرفوع أو بوليصة سارية.
// التقرير قراءة بس: مفيش أي تعديل على النقلة، ومفيش أي أثر مالي.

// تصنيف نقي لنقلة واحدة — بيتست لوحده
// o: { code, status, _fin, _pod, _bol, delivery_date, client }
function classify(o) {
  const closed = !!o && (o._fin === true || o._fin === 1);
  const pod = Number(o && o._pod) || 0;
  const bol = Number(o && o._bol) || 0;
  if (!closed) return { needs_attention: false, why: 'NOT_CLOSED' };
  if (pod > 0) return { needs_attention: false, why: 'HAS_POD' };
  if (bol > 0) return { needs_attention: false, why: 'HAS_BOL' };   // بوليصة سارية = إثبات كافٍ ولو الـPOD مش مرفوع
  return { needs_attention: true, why: 'NO_PROOF' };
}

// القايمة من الذاكرة المحسوبة (computeAll) — نفس مصدر شاشة العمليات، مفيش استعلام موازي
function list(comp, opts) {
  const o = opts || {};
  const rows = ((comp && comp.R && comp.R.operations) || []).filter((x) => String(x.status || '') !== 'ملغاة');
  const out = [];
  for (const op of rows) {
    const c = classify(op);
    if (!c.needs_attention) continue;
    out.push({
      code: op.code, client: op.client || null, client_name: op.client_name || '',
      from_place: op.from_place || '', to_place: op.to_place || '',
      delivery_date: op.delivery_date || null, start_date: op.start_date || null,
      status: op.status || '', client_price: op.client_price == null ? null : +op.client_price,
      cur: op.c_cur || 'EGP', truck: op.truck || null, driver: op.driver || null,
      days_since: (() => { const d = String(op.delivery_date || op.start_date || '').slice(0, 10); if (!d) return null; const ms = Date.parse(d + 'T00:00:00Z'); return Number.isFinite(ms) ? Math.max(0, Math.round((Date.now() - ms) / 864e5)) : null; })(),
    });
  }
  out.sort((a, b) => (b.days_since == null ? -1 : b.days_since) - (a.days_since == null ? -1 : a.days_since));
  const lim = Math.min(2000, Math.max(1, +o.limit || 500));
  return { total: out.length, rows: out.slice(0, lim), closed_checked: rows.length };
}

async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'reports' || p[1] !== 'no-proof') return false;
  const SEE = ['admin', 'executive', 'operations', 'accountant', 'fin_mgr', 'ops_mgr'];
  if (!u || !SEE.includes(u.role)) throw forbid('تقرير النقلات بلا إثبات للمكتب والحسابات والإدارة');
  if (method !== 'GET') throw nf();
  const K = require('./compute');
  return send(res, 200, list(K.computeAll())), true;
}

module.exports = { classify, list, route };
