// DEF-049 — «تحذير BELOW_SUPPLIER مش بيتسجل · truck_pct افتراضي مكتوب في الكود».
// القاعدة: لو نصيب العربية من النسبة (truck_pct × سعر العميل) أقل من سعر المورد المسجّل ⇒
//   تحذير SPLIT-BELOW-SUPPLIER + سطر تدقيق split_below_supplier، والقسمة الفعلية بتحاسب سعر المورد بالظبط.
//   النسبة من الإعدادات (settings.truck_pct) أو الافتراضي من ratedefaults (مش رقم مدفون في المحرك).
const H = require('./_evharness').boot('def049');
const D = H.D, PL = require('../pricelayer'), RD = require('../ratedefaults');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const setS = (k, v) => { if (v == null) D.db.prepare('DELETE FROM settings WHERE k=?').run(k); else D.db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, JSON.stringify(v)); D.bump(); };

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

  // ١) النسبة الافتراضية من ratedefaults — مش رقم مكتوب في المحرك
  ok('الافتراضي في ratedefaults (مش مدفون في pricelayer)', typeof RD.DEFAULT_TRUCK_PCT === 'number' && RD.DEFAULT_TRUCK_PCT > 0, RD.DEFAULT_TRUCK_PCT);

  // ٢) النسبة الافتراضية أقل من سعر المورد ⇒ تحذير + تدقيق
  setS('truck_pct', null);
  const a = PL.splitPrice(100000, 'single', 95000, 0, null, { operation: 'OP-049', by: 'tester' });
  const w = a.warn_below_supplier;
  ok('نصيب العربية من النسبة أقل من المورد ⇒ تحذير SPLIT-BELOW-SUPPLIER', !!w && w.code === 'SPLIT-BELOW-SUPPLIER', w && w.code);
  ok('التحذير بيقول النصيب من النسبة والفرق', !!w && r2(w.truck_share) === r2(RD.DEFAULT_TRUCK_PCT * 100000) && r2(w.shortfall) === r2(95000 - RD.DEFAULT_TRUCK_PCT * 100000), w && { share: r2(w.truck_share), short: r2(w.shortfall) });
  ok('القسمة الفعلية بتحاسب سعر المورد بالظبط', r2(a.cost_budget) === 95000, a.cost_budget);
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='split_below_supplier' AND code='OP-049' ORDER BY at DESC").get();
  ok('التحذير اتسجل في التدقيق split_below_supplier', !!aud, aud && { action: aud.action, entity: aud.entity });

  // ٣) مورد أقل من النصيب ⇒ مفيش تحذير
  const b = PL.splitPrice(100000, 'single', 50000, 0, null, { operation: 'OP-049B' });
  ok('مورد أقل من نصيب النسبة ⇒ مفيش تحذير', b.warn_below_supplier == null, b.warn_below_supplier);

  // ٤) الإعداد بيغيّر الحد: truck_pct ٨٠٪ ⇒ مورد ٨٥٬٠٠٠ يطلع تحذير، ومورد ٧٥٬٠٠٠ لأ
  setS('truck_pct', 0.8);
  const c = PL.splitPrice(100000, 'single', 85000, 0, null, { operation: 'OP-049C' });
  ok('بعد ضبط truck_pct = ٨٠٪: مورد ٨٥٬٠٠٠ ⇒ تحذير', !!c.warn_below_supplier && r2(c.warn_below_supplier.shortfall) === 5000, c.warn_below_supplier && r2(c.warn_below_supplier.shortfall));
  const d = PL.splitPrice(100000, 'single', 75000, 0, null, { operation: 'OP-049D' });
  ok('وبنفس الإعداد: مورد ٧٥٬٠٠٠ ⇒ مفيش تحذير', d.warn_below_supplier == null, d.warn_below_supplier);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
