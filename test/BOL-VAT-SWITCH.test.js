'use strict';
// ============================================================================
// test/BOL-VAT-SWITCH.test.js — البند: BOL-VAT-SWITCH
//   «الضريبة بسويتش — سطر الضريبة يظهر على البوليصة بس لما يكون مفعّل/مسجّل، مش ١٤٪ مثبتة»
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦: «مانقدر نفتحه ونلغيه على أي طلب» — ومحمد أو المبيعات أو
//   المدير المالي بس اللي بيحددها (أمر الأب ٢٩ ديسمبر)، ومفيش افتراضي.
//   node test/BOL-VAT-SWITCH.test.js
// ============================================================================
const N = require('./_named')('BOL-VAT-SWITCH');
const VG = N.req('vatguard');
const VS = N.req('vatswitch');
const D = N.boot();
const db = D.db;

try {
  // ── ١) السويتش على الطلب نفسه هو الحاكم ────────────────────────────────────
  N.ok(VG.vatApplies({ c_vat: 'نعم' }) === true, '١) اختيار «نعم» على البوليصة ⇒ الضريبة بتتحسب');
  N.ok(VG.vatApplies({ c_vat: 'لا' }) === false, '٢) اختيار «لا» على البوليصة ⇒ مفيش ضريبة');
  N.ok(VG.bolChoice({ c_vat: 'نعم' }) === 'yes' && VG.bolChoice({ c_vat: 'لا' }) === 'no' && VG.bolChoice({}) === 'unset', '٣) قراءة الاختيار: نعم/لا/فاضي');

  // ── ٢) مفيش افتراضي: لا مفتاح ولا اختيار ⇒ مقفول ───────────────────────────
  N.ok(VG.vatApplies({}) === false, '٤) بوليصة مااختارتش والإعداد العام مقفول ⇒ مفيش ضريبة (مفيش ١٤٪ مثبتة)');

  // مفتاح الإعداد العام مكتوب مباشرة (مش من بوابة vatgate) = مش تفعيل معتبر ⇒ لسه مقفول
  try { db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered',?)").run(JSON.stringify(true)); } catch (e) { }
  N.ok(VG.vatApplies({}) === false, '٥) مفتاح vat_registered مكتوب برّه البوابة مش تفعيل معتبر ⇒ لسه مقفول');
  N.ok(VG.vatApplies({ c_vat: 'نعم' }) === true, '٦) الاختيار الصريح «نعم» على البوليصة بيفتح حتى مع مفتاح غير معتبر');

  // ── ٣) تغيير السويتش: القيم والمين وامتى ───────────────────────────────────
  const ch = VS.checkChange({ existing: { c_vat: '', status: 'مفتوحة' }, to: 'نعم', user: { username: 'mohamed' }, at: '2026-12-29T15:00:00+02:00' });
  N.ok(ch.ok === true && ch.changed === true && ch.on === true, '٧) فتح السويتش من فاضي إلى «نعم» مسموح');
  N.ok(ch.record && ch.record.by === 'mohamed' && ch.record.at === '2026-12-29T15:00:00+02:00' && ch.record.from === '' && ch.record.to === 'نعم', '٨) التغيير مسجّل: مين عدّل وامتى وقبل/بعد');

  const same = VS.checkChange({ existing: { c_vat: 'نعم', status: 'مفتوحة' }, to: 'نعم' });
  N.ok(same.ok === true && same.changed === false, '٩) نفس القيمة ⇒ مفيش تغيير مسجّل');

  const bad = VS.checkChange({ existing: { c_vat: '', status: 'مفتوحة' }, to: 'يمكن' });
  N.ok(bad.ok === false && bad.code === 'VAT_SWITCH_BAD_VALUE', '١٠) قيمة غير معروفة ⇒ مرفوضة (نعم/لا بس)');

  const locked = VS.checkChange({ existing: { c_vat: 'نعم', status: 'مقفلة مالياً' }, to: 'لا' });
  N.ok(locked.ok === false && locked.code === 'VAT_SWITCH_LOCKED', '١١) نقلة مقفولة ماليًا ⇒ السويتش مايتغيّرش');

  // ── ٤) الطباعة: السطر مش ثابت ١٤٪ ─────────────────────────────────────────
  const BOL = N.read('bol.js');
  N.ok(/M\.vat_registered && M\.vat_recorded != null/.test(BOL), '١٢) سطر الضريبة في الطباعة مشروط بالمفتاح والمبلغ المسجّل');
  N.ok(!/<th>ضريبة القيمة المضافة[^`]*<\/tr>`\}/.test(BOL.replace(/M\.vat_registered && M\.vat_recorded != null/g, '')), '١٣) مفيش سطر ضريبة برّه الشرط (مش ١٤٪ مثبتة)');

  // ── ٥) بوابة الإصدار متقفلش بوليصة ضريبتها مقفولة ─────────────────────────
  const B = N.req('bol');
  if (typeof B.vatBaseCheck === 'function') {
    const off = B.vatBaseCheck({ money: { vat: 0, vat_rate: 0.14, client_prevat: 18200 } }, 'OP-NO-VAT-SWITCH');
    N.ok(off.ok === true && off.off === true, '١٤) ضريبة مقفولة ⇒ بوابة الإصدار بتعدّي وبتعلّم off');
  } else N.ok(false, '١٤) bol.vatBaseCheck مش موجود');
} catch (e) { N.ok(false, 'الفحص وقع', String(e && e.message || e)); }
N.done();
