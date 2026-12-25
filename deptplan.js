'use strict';
// deptplan.js — ١٨ ديسمبر ٢٠٢٦ (بند ٣٥٣: «مراجعة أسبوعية لكل قسم على رقمه — القسم المسؤول يشرح أي فرق في نفس اليوم»)
//
// الفكرة: لكل قسم خطة شهرية برقم (نقلات / عملاء / عربيات / تحصيل…). آخر الشهر (أو أي وقت) بنقارن
// الرقم الفعلي بالخطة، وأي فرق **لازم** يتفسّر بكلام مكتوب من القسم المسؤول. الفرق الصفري مش محتاج تفسير.
//
// الكيان والجدول (`dept_plans`) في meta.js — ملك وكيل النشر. الملف ده بيحسب ويحكم ويسجل التفسير.
const r2 = (x) => Math.round((+x || 0) * 100) / 100;

function variance(target, actual) {
  const t = r2(target), a = r2(actual); const diff = r2(a - t);
  return { target: t, actual: a, diff: diff, pct: t ? r2((diff / t) * 100) : null, over: diff > 0, under: diff < 0 };
}

// الفرق مش صفر ومفيش تفسير مكتوب = محتاج تفسير
function needsExplanation(row) {
  if (!row) return false;
  const v = variance(row.target, row.actual);
  if (v.diff === 0) return false;
  return !String(row.explained_at || '').trim();
}

// التفسير: كلام مكتوب من القسم المسؤول (١٠ حروف على الأقل) + مين كتبه وامتى
function explain(row, u, note) {
  const why = String(note || '').trim();
  if (why.length < 10) { const e = new Error('اكتب تفسير الفرق (١٠ حروف على الأقل)'); e.status = 400; e.code = 'NEED_NOTE'; throw e; }
  const who = (u && (u.username || u.name)) || null;
  if (!who) { const e = new Error('مَن يفسّر؟ يجب أن يكون مستخدماً مسجّلاً'); e.status = 400; e.code = 'NO_USER'; throw e; }
  return { explained_at: require('./dzday').today(), explained_by: who, explain_note: why.slice(0, 300) };
}

// بند DEPT-PLAN-ALERT (2026-12-25): عمود explained_at مش موجود على برود، فكل صف كان بيتحسب
// «مش مفسّر» والتنبيه يفضل شغال على نفس الصفوف للأبد. بنفرّق بين «الصف مش مفسّر» و«تتبّع التفسير
// مش متثبّت في القاعدة». تتبّع مش متثبّت ⇒ مفيش تنبيه كاذب، وبنقولها صريحة في status().
function trackingOn(db) {
  try {
    const cols = db.prepare('PRAGMA table_info(dept_plans)').all().map((c) => c.name);
    return cols.indexOf('explained_at') >= 0;
  } catch (e) { return false; }
}
function status(db) {
  try {
    const n = db.prepare('SELECT count(*) c FROM dept_plans').get().c;
    return { table: true, tracking: trackingOn(db), rows: Number(n) || 0 };
  } catch (e) { return { table: false, tracking: false, rows: 0 }; }
}
// كل الصفوف اللي محتاجة تفسير (لتنبيه الأسبوع) — بس لو التتبّع متثبّت
function pending(list, db) {
  if (db && !trackingOn(db)) return [];
  return (list || []).filter(needsExplanation);
}

module.exports = { variance, needsExplanation, explain, pending, trackingOn, status };
