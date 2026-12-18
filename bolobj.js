'use strict';
// bolobj.js — 2026-12-18 (بند ١٧١): تحفّظ العميل على البوليصة يوصل للناقل نفسه.
// الحالي: الاعتراض بيتسجل في bol_decisions (portal.js:1055-1066) والإشعار بيروح للمدراء بس.
// الناقل هو اللي بيتحمّل الواقعة، فلازم يوصله نص التحفظ في نفس اليوم.
function objectionNotice(bolNo, reason) {
  const no = String(bolNo || '').trim();
  if (!no) return null;
  const r = String(reason == null ? '' : reason).replace(/\r/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  return {
    title: 'اعتراض العميل على بوليصة',
    body: no + (r ? ' — ' + r : ''),
    url: '/supplier/#/operations',
    tag: 'bolobj-' + no,
  };
}
module.exports = { objectionNotice };
