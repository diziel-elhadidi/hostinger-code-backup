'use strict';
// =====================================================================================
// wire-extra.js — 2026-12-12: مكان واحد لربط الموديولات الإضافية (توثيق · صلاحيات · المطلوب مني)
// السيرفر بينده مرة واحدة: if (await require('./wire-extra')({...})) return;
// كل موديول يقرر إن كان المسار مساره ويرجع true.
// =====================================================================================
module.exports = async function wireExtra(ctx) {
  const p = ctx.p || [];
  if (p[0] === 'doccenter') return !!(await require('./doccenter').route(ctx));
  if (p[0] === 'caps') return !!(await require('./caps').route(ctx));
  if (p[0] === 'mytodo') return !!(await require('./mytodo').route(ctx));
  return false;
};
