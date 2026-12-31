'use strict';
// _navgate.js — مساعد للتيستات (مش تيست لوحده).
// بيسحب قاعدة صلاحية الشاشات `_allowedBase` + هب التقارير `reportTiles` من public/app.js
// وينفّذهم هنا في نود عشان نختبر سلوك القايمة والهب من غير متصفح.
const fs = require('node:fs');
const path = require('node:path');

function loadAllowed(root) {
  const src = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const lines = src.split('\n');
  const iDeny = lines.findIndex((l) => l.includes('const DENY = {'));
  const iBase = lines.findIndex((l) => l.startsWith('const _allowedBase = (k) =>'));
  if (iDeny < 0) throw new Error('DENY مش موجود في public/app.js');
  if (iBase < 0) throw new Error('_allowedBase مش موجود في public/app.js');
  // بناخد كل السطور من DENY لحد _allowedBase (فيهم ثوابت القاعدة الجديدة) وننفذهم مع بعض
  const body = lines.slice(iDeny, iBase + 1).join('\n').replace('const _allowedBase = ', 'const __base = ');
  const factory = new Function('m', 'E', 'HR_ALLOW', 'PARTY_VIEWS', body + '\nreturn __base;');
  const allowed = (user, E) => factory(
    { user: Object.assign({ role: 'driver', role_full: 'driver', is_owner: false, it_perms: null, party_sides: [] }, user) },
    E || {}, {}, {});
  return { allowed, src };
}

// بطاقات هب «التقارير» اللي بتظهر لدور معيّن (reportTiles بتفلتر بـ S.allowed)
function tilesFor(src, allowedFn) {
  const i = src.indexOf('function reportTiles()');
  const j = src.indexOf('async function pageReports', i);
  if (i < 0 || j < 0) throw new Error('reportTiles مش موجود في public/app.js');
  const body = src.slice(i, j);
  const fn = new Function('S', body + '\nreturn reportTiles;')({ allowed: allowedFn });
  return fn();
}

module.exports = { loadAllowed, tilesFor };
