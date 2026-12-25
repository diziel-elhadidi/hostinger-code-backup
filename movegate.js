'use strict';
// movegate.js — UJ-DEP-27: شروط «تحرك للتحميل» (مرحلة ٥) مبنية في مكان واحد.
// الملف نقي: بياخد بيانات جاهزة ويرجّع قائمة شروط + هل ينفع يتحرك. مفيش قاعدة بيانات ولا سيرفر، عشان يتست لوحده.
// القاعدة: الشروط تظهر كلها (المتحقق والناقص) — مفيش زر مخفي بدون سبب. الزر يظهر لما كل الشروط تتحقق.

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// input: {
//   stage_no, has_truck, has_driver, client_ok, accept_state,
//   deposit: { mode, ok, required, collected, missing, cur, deposit_pct } | null,
//   شرط الديبوزيت في الرد بيشيل كمان: required · collected · missing · currency · mode · percent
//   permits: [{ label, exp }] | null
// }
function readiness(input) {
  const i = input || {};
  const cond = [];
  // extra: حقول زيادة على الشرط (مبالغ الشروط المالية) — بتتضاف جوه الشرط من غير ما تغيّر الحقول الموجودة
  const add = (key, label, ok, why, extra) => cond.push(Object.assign({ key, label, ok: !!ok, why: ok ? null : (why || null) }, extra || {}));

  add('assign', 'عربية وسواق مسندين للنقلة', !!(i.has_truck && i.has_driver), !i.has_truck ? 'مفيش عربية على النقلة' : 'مفيش سواق على النقلة');
  add('client', 'موافقة العميل على الشاحنة', require('./statuskeys').isApproved(i.client_ok), i.client_ok ? 'العميل رد بـ«' + i.client_ok + '»' : 'العميل لسه ماوافقش');
  const acc = String(i.accept_state || '');
  add('accept', 'موافقة مالك العربية وقبول السواق', acc === 'accepted', acc === 'pending_owner' ? 'مستنية موافقة مالك العربية' : acc === 'pending_driver' ? 'مستنية قبول السواق' : 'الرحلة لسه ما اتقبلتش من الطرفين');

  const d = i.deposit;
  const depositMode = (d && d.mode) ? String(d.mode) : null;   // وضع بوابة الديبوزيت زي ما هو من الإعداد
  if (d && d.mode !== 'off') {
    const missing = +d.missing || 0;
    // PAY-GATE-FAIL-CLOSED (٢٢ ديسمبر ٢٠٢٦): لو الفحص نفسه وقع (d.error) الشرط يبقى فاشل بسببه الظاهر،
    //   مش «ناقص 0» ومش شرط غايب. وضع warn بيفضل غير مانع (الوضع هو اللي بيحكم).
    const okDep = d.error ? (String(d.mode) === 'warn') : (d.mode === 'warn' || missing <= 0.009);   // وضع warn بيسجل بس — مبيوقفش التحرك
    // UJ-DEP-26 (طلب وكيل اللوحة ٢٢ ديسمبر): الشاشة محتاجة ترسم «المطلوب · المتحصل · الناقص» —
    // المبالغ بتتضاف جوه الشرط نفسه، والحقول القديمة (key/label/ok/why) زي ما هي.
    add('deposit', 'الديبوزيت متحصل', okDep, d.error ? String(d.error) : 'ناقص ' + (missing).toLocaleString('en-US') + ' ' + (d.cur || 'EGP') + ' من العربون', {
      required: d.error ? null : r2(+d.required || 0),
      collected: d.error ? null : r2(+d.collected || 0),
      missing: d.error ? null : r2(missing),
      note: d.error ? String(d.error) : null,   // السبب يفضل معروض حتى في وضع warn
      currency: d.cur || 'EGP',
      mode: d.mode || null,
      percent: d.deposit_pct == null ? null : r2(+d.deposit_pct || 0),
    });
  }

  const perms = Array.isArray(i.permits) ? i.permits : [];
  const bad = perms.filter((p) => !p || !p.exp || String(p.exp).slice(0, 10) < String(i.today || new Date().toISOString().slice(0, 10)));
  if (perms.length) add('permits', 'تصاريح سارية', bad.length === 0, bad.length ? 'تصريح ناقص/منتهي: ' + bad.map((p) => (p && p.label) || 'تصريح').join(' · ') : null);

  const blockers = cond.filter((c) => !c.ok);
  const stage = +i.stage_no || 0;
  return {
    stage_no: stage,
    already_moved: stage >= 5,
    can_move: blockers.length === 0 && stage < 5,
    conditions: cond,
    blockers,
    deposit_mode: depositMode,   // موجود دايماً (حتى لو الوضع off) عشان الشاشة تفرّق بين warn و block و off
    checked_at: i.today || null,
  };
}

module.exports = { readiness };
