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
module.exports = { pick, target };
