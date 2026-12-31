'use strict';
// ============================================================================
// assets.js — ٣١ ديسمبر ٢٠٢٦ (BTN-ASSETS-404): شاشة «الأصول والإهلاك» كانت بتنادي
//   `assets` و`assets/<code>/post` ومالهاش أي راوت ⇒ ٤٠٤ في القايمة والإضافة والترحيل.
//   منطق الإهلاك **كله موجود** في `depreciation.js` (جدول fixed_assets · قسط شهري · schedule ·
//   postMonth اللي بيكتب قيد GL فعلي وidempotent). الملف ده **وصل بس** — مفيش أي حساب إهلاك جديد
//   ومفيش قيد جديد بيتكتب من هنا؛ الترحيل بينادي `postMonth` نفسها.
// ============================================================================
const D = require('./db');
const DEP = require('./depreciation');

const READ = ['admin', 'executive', 'accountant', 'reviewer'];
const WRITE = ['admin', 'executive', 'accountant'];

function view(a) {
  const sched = DEP.schedule(a);
  const posted = new Map();
  try { for (const r of D.db.prepare('SELECT period, amount FROM dep_posted WHERE asset=?').all(String(a.code))) posted.set(String(r.period), +r.amount); } catch (e) { }
  let accumulated = 0, remaining = 0;
  for (const s of sched) { if (posted.has(s.period)) accumulated = Math.round((accumulated + (+posted.get(s.period) || 0)) * 100) / 100; else remaining++; }
  return {
    asset: { code: a.code, name: a.name, cost: +a.cost || 0, salvage: +a.salvage || 0, months: +a.months || 0, start_month: a.start_month, currency: a.currency || null },
    monthly: DEP.monthly(a), accumulated, book_value: Math.round(((+a.cost || 0) - accumulated) * 100) / 100, remaining_months: remaining,
  };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'assets') return false;
  const role = (u && u.role) || '';
  if (!READ.includes(role)) throw forbid('الأصول والإهلاك للإدارة والحسابات فقط');
  const need = () => { if (!WRITE.includes(role)) throw forbid('تعديل الأصول للحسابات والإدارة فقط'); };

  if (method === 'GET' && !p[1]) return send(res, 200, { assets: DEP.listAssets().map(view) }), true;

  if (method === 'POST' && !p[1]) {
    need();
    const b = await readBody(req) || {};
    return send(res, 200, { ok: true, asset: view(DEP.addAsset(b, u)) }), true;
  }

  // ترحيل شهر الأصل: نفس دالة المنتج postMonth (idempotent — الشهر المترحّل مايتكررش)
  if (method === 'POST' && p[1] && p[2] === 'post') {
    need();
    const code = decodeURIComponent(String(p[1]));
    const a = DEP.getAsset(code); if (!a) throw nf('الأصل غير موجود');
    const b = await readBody(req) || {};
    const period = String(b.period || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const before = (() => { try { return D.db.prepare('SELECT 1 FROM dep_posted WHERE asset=? AND period=?').get(code, period); } catch (e) { return null; } })();
    const made = DEP.postMonth(period, u);
    const mine = made.find((m) => String(m.asset) === code);
    return send(res, 200, { ok: true, already: !mine && !!before, period, amount: mine ? mine.amount : 0, entry_id: mine ? mine.entry_id : null, asset: view(DEP.getAsset(code)) }), true;
  }

  throw nf('مسار غير موجود');
}

module.exports = { route, view };
