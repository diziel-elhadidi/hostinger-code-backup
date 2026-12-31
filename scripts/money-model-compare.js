'use strict';
// scripts/money-model-compare.js — جدول «قبل/بعد» لتوحيد موديل الفلوس (MONEY-MODEL-RESIDUAL-VS-FIXED-PCT)
// الاستخدام على قاعدة حقيقية (قراءة فقط — مفيش أي كتابة):
//   DATA_DIR=/path/to/data NODE_ENV=production node scripts/money-model-compare.js OP-2026-130068
//   أو من غير كود: node scripts/money-model-compare.js --limit 20   (أول ٢٠ نقلة ليها سعر مورد)
// بيطبع لكل نقلة: نصيب المالك · ديزل · التأمين · الوكيل · الإداري · إجمالي العميل — بالموديلين.
const D = require('../db');

const args = process.argv.slice(2);
const limitArg = args.indexOf('--limit');
const limit = limitArg >= 0 ? Math.max(1, +args[limitArg + 1] || 20) : 0;
const codes = args.filter((a) => !a.startsWith('--') && (limitArg < 0 || args.indexOf(a) !== limitArg + 1));

function rows(codesOrLimit) {
  if (Array.isArray(codesOrLimit) && codesOrLimit.length) return codesOrLimit;
  const lim = Math.max(1, +codesOrLimit || 20);
  return D.db.prepare("SELECT code FROM operations WHERE COALESCE(supplier_price,0) > 0 AND COALESCE(client_price,0) > 0 ORDER BY start_date DESC LIMIT ?").all(lim).map((r) => r.code);
}

const n = (v) => (Number.isFinite(+v) ? +v : 0);
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;

function computeOne(code) {
  const o = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code));
  if (!o) return { code, error: 'النقلة مش موجودة' };
  const P = n(o.client_price);
  const sup = n(o.supplier_price);
  if (!(P > 0) || !(sup > 0)) return { code, error: 'مالهاش سعر عميل أو سعر مورد' };

  // (أ) الكود الحالي: pricelayer.splitPrice
  let cur = { error: 'محرك pricelayer غير متاح' };
  try {
    const PL = require('../pricelayer');
    const s = PL.splitPrice(P, 'single', sup, n(o.ins_price));
    cur = { owner: r2(s.cost_budget), diesel: r2(s.dizel_take), ins: r2(s.insurance_reserved), agent: r2(s.agent), admin: r2(s.admin), total: r2(s.invoice) };
  } catch (e) { cur = { error: String(e && e.message || e) }; }

  // (ب) الموديل اللي محمد اختاره: moneyrule.split
  let next = { error: 'محرك moneyrule غير متاح' };
  try {
    const MR = require('../moneyrule');
    const m = MR.split(P, sup);
    next = { owner: r2(m.truck != null ? m.truck : sup), diesel: r2(m.diesel), ins: r2(m.ins), agent: r2(m.agent), admin: r2(m.admin), total: r2(m.total) };
  } catch (e) { next = { error: String(e && e.message || e) }; }

  return { code, client_price: P, supplier_price: sup, current: cur, moneyrule: next,
    diff: (cur.owner != null && next.owner != null) ? { owner: r2(next.owner - cur.owner), diesel: r2(next.diesel - cur.diesel), total: r2(next.total - cur.total) } : null };
}

const list = rows(codes.length ? codes : limit);
const out = list.map(computeOne);
console.log(JSON.stringify({ engine_current: 'pricelayer.splitPrice', engine_chosen: 'moneyrule.split', count: out.length, rows: out }, null, 1));
