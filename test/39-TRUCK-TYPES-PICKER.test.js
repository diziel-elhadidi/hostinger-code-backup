'use strict';
// ============================================================================
// 39-TRUCK-TYPES-PICKER — قايمة أنواع الشاحنات في شاشة الاختيار.
//
// القاعدة (١ يناير ٢٠٢٧): السيرفر بيقبل **الأنواع المسعّرة** بس (pricing.factors → عامل truck)
//   — TRUCK-TYPE-STRICT-ON-CREATE بقرار محمد. و`meta.DEFAULT_LISTS.truck_types` هي قايمة
//   الأنواع **المعروفة** (١٨)، مش المسعّرة. الاتنين مش نفس الحاجة، والفرق مقصود.
//
// ليه اتغيّر (١ يناير ٢٠٢٧): الفحص القديم كان بيقول «كل قيمة في DEFAULT_LISTS السيرفر بيقبلها».
//   ده كان **بيعدّي على قاعدة فاضية** (مفيش أسعار ⇒ allowedCodes بترجع كل الأنواع) و**بيفشل على
//   قاعدة فيها أسعار** — يعني الفحص كان بيتوقف على حالة الداتابيز مش على السلوك.
//   بقى: التيست بيزرع قايمة تسعير معروفة في setup، يرجّع الأصل في teardown، ويختبر القاعدة نفسها
//   (المسعّر بيعدّي · غير المسعّر بيترفض NOT_PRICED · قايمة العميل = المسعّر ناقص الممنوع).
// التشغيل: node test/39-TRUCK-TYPES-PICKER.test.js
// ============================================================================
const D = require('../db');
const M = require('../meta');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');

// القايمة المسعّرة اللي التيست بيزرعها — ٨ أنواع فيها «جرار» (قرار محمد ١ يناير ٢٠٢٧)
const SEED = ['تريلا ستارة', 'تريلا جوانب (صندوق)', 'تريلا فرش (سطحة)', 'تريلا مبردة', 'تريلا لوبد (معدات ثقيلة)', 'جامبو', 'تريلا', 'جرار'];
const UNPRICED = 'تريلا قلاب';   // نوع معروف (موجود في DEFAULT_LISTS) ومش مسعّر

let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const before = D.getSettings().pricing;
let seeded = false;
try {
  const cfg = JSON.parse(JSON.stringify(require('../pricing').get()));
  const f = (cfg.factors || []).find((x) => x.id === 'truck');
  if (!f) throw new Error('مفيش عامل truck في إعدادات التسعير');
  f.options = SEED.map((label) => ({ label: label, mult: 1 }));
  D.setSetting('pricing', cfg, 'test');
  seeded = true;

  const allowed = TT.allowedLabels();
  const client = CTT.clientTruckTypes(allowed);
  const known = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_types) || [];

  ok(JSON.stringify(allowed) === JSON.stringify(SEED), '٠) القايمة المسعّرة اللي زرعها التيست = ٨ أنواع', allowed);
  ok(JSON.stringify(client) === JSON.stringify(CTT.clientTruckTypes(SEED)), '١) اللي بيوصل للعميل = المسعّر ناقص الممنوع، بنفس الترتيب', client);
  ok(client.length === 8, '٢) عدد الأنواع اللي بيشوفها العميل ٨ بالظبط', client.length);
  for (const bad of CTT.HIDDEN) ok(!client.some((t) => String(t).includes(bad)), '٣) مفيش نوع ممنوع على العميل: ' + bad, client);
  ok(client.includes('جرار') && TT.check('جرار').ok, '٤) «جرار» في قايمة العميل والسيرفر بيقبله (قرار محمد: جرار يفضل)', { client, chk: TT.check('جرار') });
  ok(client.every((v) => TT.check(v).ok), '٥) كل قيمة في قايمة العميل السيرفر بيقبلها', client.filter((v) => !TT.check(v).ok));
  { const r = TT.check(UNPRICED); ok(!r.ok && r.why === 'NOT_PRICED', '٦) نوع معروف وغير مسعّر («' + UNPRICED + '») بيترفض بـNOT_PRICED', r); }
  ok(known.includes(UNPRICED), '٧) النوع غير المسعّر لسه في قايمة الأنواع المعروفة (DEFAULT_LISTS) — الفرق مقصود مش سهو', { known: known.length });
  ok(M.truckTypesI18n(client).length === client.length, '٨) الترجمة الإنجليزية بتشتغل على اللي بيشوفه العميل');
} finally {
  if (seeded) {
    try {
      if (before === undefined || before === null) D.db.prepare("DELETE FROM settings WHERE k='pricing'").run();
      else D.setSetting('pricing', before, 'test');
    } catch (e) { console.log('teardown فشل: ' + (e && e.message)); }
  }
}
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
