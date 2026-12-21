'use strict';
// alias اسم ثابت لملف التطبيق: /download/diziel-client.apk → آخر نسخة موجودة فعلًا في سجل app_builds.
// السبب: الاسم الثابت كان بيرجع صفحة HTML بـ200، فاللي بيضغط «نزّل» بيحمّل صفحة باسم APK.
function pick(app) {
  if (!app) return '';
  if (app.latest && app.latest.available && app.latest.url) return String(app.latest.url);
  return app.fallback ? String(app.fallback) : '';
}
function target(registry, key) {
  const list = (registry && registry.apps) || [];
  return pick(list.find((x) => x && x.key === key) || null);
}
// 2026-12-21: لو سجل app_builds فاضي، منسيبش المستخدم يروح على رابط ميت (diziel.com).
//   بندوّر على أحدث ملف APK فعلي في مجلد التطبيق ونرجّعه.
function fromDisk(key) {
  try {
    const fs = require('fs'), path = require('path');
    const dir = path.join(__dirname, 'public', 'download', 'apk', String(key || ''));
    const list = fs.readdirSync(dir).filter((f) => /\.apk$/i.test(f));
    if (!list.length) return '';
    const best = list.map((f) => { const p = path.join(dir, f); return { f, t: fs.statSync(p).mtimeMs }; }).sort((a, b) => b.t - a.t)[0];
    return '/download/apk/' + key + '/' + encodeURIComponent(best.f);
  } catch (e) { return ''; }
}
function targetOrDisk(registry, key) { return fromDisk(key) || target(registry, key); }

module.exports = { pick, target, fromDisk, targetOrDisk };
