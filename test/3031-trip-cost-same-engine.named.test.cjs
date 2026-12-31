'use strict';
// test/3031-trip-cost-same-engine.named.test.cjs — 3031 حاسبة تكلفة النقلة (داخلية)
//   المبدأ اللي بيتأكد هنا: **مفيش معادلة جديدة** — الحاسبة بترجّع نفس أرقام pricing.costFloor وpricing.quote.
//   + الحماية: عميل/سواق ممنوع · تشغيل/مبيعات مسموح · مسافة/وزن ناقص = خطأ عربي · صفر قسمة على صفر.
const H = require('./_evharness').boot('tc3031');
const TC = require('../tripcost');
const PL = require('../pricing');

const t = (label, fn) => { try { const r = fn(); console.log((r === true || r === undefined ? '✓ ' : '✗ ') + label + (r === true || r === undefined ? '' : ' — ' + r)); return r === true || r === undefined; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); return false; } };
let pass = 0, fail = 0;
const ok = (label, fn) => { if (t(label, fn)) pass++; else fail++; };

// نوع العربية من قايمة التسعير الحقيقية (الفيكستشر مش فيه «تريلا ستارة»)
const CFG0 = PL.get() || {};
const TYPES = (CFG0.truck_types && CFG0.truck_types.length ? CFG0.truck_types : Object.keys(CFG0.truck_type_factor || {})) || [];
const TRUCK = TYPES[0] || '';
const IN = { km: 300, tons: 30, pallets: 30, truck: TRUCK, cargo: 'جافة' };

// ١) نفس محرك التسعير — التكلفة والبيع من pricing نفسه
ok('3031 · التكلفة = pricing.costFloor بنفس المدخلات (مفيش معادلة موازية)', () => {
  const out = TC.compute(IN);
  const cfg = PL.get();
  const ref = PL.costFloor(cfg, { km: 300, tons: 30, truck: TRUCK, rough_km: 0 });
  // لو موديل التكلفة مقفول: الحاسبة لازم تقول null زي pricing بالظبط — مش تخترع رقم
  const oc = (out.cost && out.cost.on) ? Number(out.cost.total) : null;
  const rc = (ref && ref.on) ? Number(ref.direct) : null;
  if (rc === null) return (oc === null ? true : ('الحاسبة اخترعت تكلفة (' + oc + ') والمحرك بيقول مفيش'));
  return oc === rc ? true : ('حاسبة=' + oc + ' · pricing=' + rc);
});

ok('3031 · سعر البيع = pricing.quote بنفس المدخلات', () => {
  const out = TC.compute(IN);
  const cfg = PL.get();
  let ref = null; try { ref = PL.quote(cfg, { km: 300, tons: 30, truck_type: TRUCK, cargo: 'جافة', trucks: 1 }, (m) => { throw new Error(m); }); } catch (e) { ref = null; }
  const refTotal = ref && (ref.total != null ? ref.total : ref.price);
  if (refTotal == null) return (out.sell == null ? true : 'الحاسبة طلعت سعر والمحرك مش طالع سعر');
  return Number(out.sell) === Number(refTotal) ? true : ('حاسبة=' + out.sell + ' · pricing=' + refTotal);
});

// ٢) الحماية بالأدوار
ok('3031 · عميل (portal) ممنوع', () => TC.canUse({ role: 'portal' }) === false);
ok('3031 · سواق (driver) ممنوع', () => TC.canUse({ role: 'driver' }) === false);
ok('3031 · تشغيل (operations) مسموح', () => TC.canUse({ role: 'operations' }) === true);
ok('3031 · مبيعات (sales) مسموح', () => TC.canUse({ role: 'sales' }) === true);

// ٣) مدخلات ناقصة ⇒ رسالة عربية
ok('3031 · مسافة ناقصة ⇒ خطأ عربي', () => { try { TC.compute({ tons: 30 }); return 'مفيش خطأ'; } catch (e) { return /المسافة/.test(e.message) ? true : ('رسالة غلط: ' + e.message); } });
ok('3031 · وزن ناقص ⇒ خطأ عربي', () => { try { TC.compute({ km: 300 }); return 'مفيش خطأ'; } catch (e) { return /الحمولة|الطن/.test(e.message) ? true : ('رسالة غلط: ' + e.message); } });

// ٤) صفر قسمة على صفر
ok('3031 · بالتات = ٠ ⇒ مفيش قسمة على صفر (per-pallet = null)', () => {
  const out = TC.compute({ km: 300, tons: 30, pallets: 0, truck: 'تريلا ستارة', cargo: 'جافة' });
  const pp = out.per_pallet || out.perPallet || null;
  const vals = pp ? Object.values(pp) : [];
  return vals.every((v) => v == null || Number.isFinite(v)) ? true : ('قيم غلط: ' + JSON.stringify(pp));
});

ok('3031 · الرد معلّم internal وبيحذّر إنه داخلي', () => { const out = TC.compute(IN); return out.internal === true && /داخلي/.test(String(out.warning || '')) ? true : JSON.stringify({ internal: out.internal, warning: out.warning }); });

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
