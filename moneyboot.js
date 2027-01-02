'use strict';
// ============================================================================
// moneyboot.js — حارس الإقلاع المالي (أمر main ٢ يناير ٢٠٢٧)
//
//   • مفتاح مالي **غايب** ⇒ يتزرع من ratedefaults + صف تدقيق `rate_seeded`
//     (المفتاح · القيمة · إنه كان غايب). قاعدة جديدة بتقلع بأرقام محمد من أول يوم.
//   • مفتاح **موجود بـ٠** وافتراضيه > ٠ ⇒ تحذير عالي في اللوج + صف تدقيق `rate_zeroed`.
//     **القيمة ما تتغيّرش** — الصفر ممكن يكون قرار (التأمين كان مقفول بقرار ٢٨٢ لحد ٢ يناير).
//   • **الإقلاع ما بيترفضش** في أي حالة: وقوف النظام مش حماية.
//
//   `vat_rate` مستثنى من الزرع عن قصد: تفعيل الضريبة قرار مالك من بوابة vatgate،
//   مش رقم بيتزرع في الإقلاع. بيتحذّر عليه بس لو غايب.
// ============================================================================
const RD = require('./ratedefaults');

const SEEDABLE = [
  ['truck_pct', () => RD.DEFAULT_TRUCK_PCT],
  ['diesel_pct', () => RD.DEFAULT_COMM_PCT],
  ['agent_commission_pct', () => RD.DEFAULT_AGENT_PCT],
  ['admin_fee_pct', () => RD.DEFAULT_ADMIN_ON_TOP_PCT],
  ['insurance_reserve_pct', () => RD.DEFAULT_INSURANCE_RESERVE_PCT],
];
// مفاتيح بتتحذّر بس (مش بتتزرع)
const WARN_ONLY = [
  ['vat_rate', () => RD.DEFAULT_VAT_RATE],
];

let _done = false;
let _report = null;

function _num(v) { const n = +v; return Number.isFinite(n) ? n : null; }

function runOnce(force) {
  if (_done && !force) return _report;
  _done = true;
  const rep = { seeded: [], zeroed: [], missing: [], errors: [] };
  try {
    const D = require('./db');
    // القرار على **الجدول الخام** مش على العرض المدمج: getSettings بتحقن افتراضيات مخفية،
    // فمفتاح مش متسجل بيبان بقيمة — وده اللي خلّى قاعدة جديدة تقلع بتأمين ٠.
    const _raw = (k) => { try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); return r ? r.v : null; } catch (e) { return null; } };
    const S = {}; for (const [k] of SEEDABLE.concat(WARN_ONLY)) S[k] = _raw(k);
    for (const [key, def] of SEEDABLE) {
      const raw = S[key];
      const absent = raw == null || String(raw).trim() === '';
      if (absent) {
        const val = def();
        try {
          // setSetting بيزوّد نسخة الإعدادات فيبان التغيير فورًا في getSettings (الكاش بيتفك بالنسخة).
          if (typeof D.setSetting === 'function') D.setSetting(key, val, 'system');
          else D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(key, String(val));
          try { D.audit('system', 'rate_seeded', 'settings', key, { key, value: val, was: 'absent', where: 'moneyboot' }); } catch (e2) { rep.errors.push('audit:' + key); }
          rep.seeded.push({ key, value: val });
          try { if (typeof D.bump === 'function') D.bump(); if (typeof D._dropSetCache === 'function') D._dropSetCache(); } catch (e7) { }
        } catch (e1) { rep.errors.push('seed:' + key + ':' + (e1 && e1.message)); }
        continue;
      }
      const n = _num(raw);
      const d = def();
      if (n === 0 && d > 0) {
        rep.zeroed.push({ key, value: n, default: d });
        try { console.warn('[moneyboot] مفتاح مالي على الصفر: ' + key + ' = 0 والافتراضي ' + d + ' — القيمة ما اتغيّرتش، بس ده قرار لازم يكون معروف.'); } catch (e3) { }
        try { D.audit('system', 'rate_zeroed', 'settings', key, { key, value: n, default: d, where: 'moneyboot' }); } catch (e4) { rep.errors.push('audit:' + key); }
      }
    }
    for (const [key, def] of WARN_ONLY) {
      const raw = S[key];
      const absent = raw == null || String(raw).trim() === '';
      if (absent) {
        rep.missing.push({ key, default: def() });
        try { console.warn('[moneyboot] مفتاح مالي غايب ومش بيتزرع: ' + key + ' — سجّله من بوابته.'); } catch (e5) { }
        try { D.audit('system', 'rate_missing', 'settings', key, { key, default: def(), seeded: false, where: 'moneyboot' }); } catch (e6) { rep.errors.push('audit:' + key); }
      }
    }
  } catch (e) {
    rep.errors.push('boot:' + (e && e.message));
  }
  _report = rep;
  return rep;
}

module.exports = { runOnce, _reset: () => { _done = false; _report = null; }, SEEDABLE, WARN_ONLY };
