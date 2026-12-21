'use strict';
// movegate.js — UJ-DEP-27: شروط «تحرك للتحميل» (مرحلة ٥) مبنية في مكان واحد.
// الملف نقي: بياخد بيانات جاهزة ويرجّع قائمة شروط + هل ينفع يتحرك. مفيش قاعدة بيانات ولا سيرفر، عشان يتست لوحده.
// القاعدة: الشروط تظهر كلها (المتحقق والناقص) — مفيش زر مخفي بدون سبب. الزر يظهر لما كل الشروط تتحقق.

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// input: {
//   stage_no, has_truck, has_driver, client_ok, accept_state,
//   deposit: { mode, ok, required, collected, missing, cur } | null,
//   permits: [{ label, exp }] | null
// }
function readiness(input) {
  const i = input || {};
  const cond = [];
  const add = (key, label, ok, why) => cond.push({ key, label, ok: !!ok, why: ok ? null : (why || null) });

  add('assign', 'عربية وسواق مسندين للنقلة', !!(i.has_truck && i.has_driver), !i.has_truck ? 'مفيش عربية على النقلة' : 'مفيش سواق على النقلة');
  add('client', 'موافقة العميل على الشاحنة', String(i.client_ok || '') === 'موافق', i.client_ok ? 'العميل رد بـ«' + i.client_ok + '»' : 'العميل لسه ماوافقش');
  const acc = String(i.accept_state || '');
  add('accept', 'موافقة مالك العربية وقبول السواق', acc === 'accepted', acc === 'pending_owner' ? 'مستنية موافقة مالك العربية' : acc === 'pending_driver' ? 'مستنية قبول السواق' : 'الرحلة لسه ما اتقبلتش من الطرفين');

  const d = i.deposit;
  if (d && d.mode !== 'off') {
    const missing = +d.missing || 0;
    const okDep = d.mode === 'warn' ? true : missing <= 0.009;   // وضع warn بيسجل بس — مبيوقفش التحرك
    add('deposit', 'الديبوزيت متحصل', okDep, 'ناقص ' + (missing).toLocaleString('en-US') + ' ' + (d.cur || 'EGP') + ' من العربون');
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
    checked_at: i.today || null,
  };
}

module.exports = { readiness };
