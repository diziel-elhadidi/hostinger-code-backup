'use strict';
// ============================================================================
// audit-blocked-report.js — تقرير تكرار صفوف audit (١ يناير ٢٠٢٧)
//
// بغرض القياس فقط: **مابي deletions حاجة**. بيطبع الأرقام + الـSQL اللي هيتنفّذ لو محمد وافق.
// السبب: ٥٤٠ ألف صف `bol_issue_blocked` معظمهم نفس (النقلة + نفس الأسباب) اتكتبوا في مسحات متكررة.
//
//   node tools/audit-blocked-report.js                 # على data/app.db
//   node tools/audit-blocked-report.js --db <path>     # قاعدة تانية
//   node tools/audit-blocked-report.js --action bol_issue_blocked
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const DB = arg('db', path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'app.db'));
const ACTION = arg('action', 'bol_issue_blocked');

if (!fs.existsSync(DB)) { console.log('مفيش قاعدة على ' + DB); process.exit(1); }
const db = new DatabaseSync(DB, { readOnly: true });
const one = (q, ...a) => { try { const r = db.prepare(q).get(...a); return r || {}; } catch (e) { return { err: e.message }; } };

const sizeMB = (fs.statSync(DB).size / 1048576).toFixed(1);
const tot = one('SELECT COUNT(*) c FROM audit').c;
const act = one('SELECT COUNT(*) c FROM audit WHERE action=?', ACTION).c;
const grp = one('SELECT COUNT(*) g FROM (SELECT code, detail FROM audit WHERE action=? GROUP BY code, detail)', ACTION).g;
const keep = grp;                       // أول صف لكل (نقلة + بصمة أسباب)
const del = act - keep;                   // الزيادة
const avgRow = one('SELECT AVG(LENGTH(COALESCE(detail,\'\')) + LENGTH(COALESCE(code,\'\')) + 60) a FROM audit WHERE action=?', ACTION).a || 0;
const freeEst = (del * avgRow / 1048576).toFixed(1);

console.log('القاعدة: ' + DB + ' · ' + sizeMB + 'MB');
console.log('audit الكلي: ' + tot + ' صف');
console.log('  ' + ACTION + ': ' + act + ' صف');
console.log('  بصمات مختلفة (نقلة + أسباب): ' + grp);
console.log('  الزيادة القابلة للمسح: ' + del + ' صف · تقدير المساحة الحرة بعد VACUUM: ' + freeEst + 'MB');
console.log('  متوسط حجم الصف: ' + Math.round(avgRow) + ' بايت');
// أي أكشن تاني فيه تكرار؟ (عشان مفيش مسح بيسكت على أكشن مش مقصود)
console.log('\nتكرار في كل الأكشنز (صفوف زيادة عن أول صف لكل نقلة+بصمة):');
try {
  for (const r of db.prepare("SELECT action, COUNT(*) n, COUNT(*)-COUNT(DISTINCT code||'|'||COALESCE(detail,'')) d FROM audit GROUP BY action HAVING d>0 ORDER BY d DESC LIMIT 12").all()) {
    console.log('  ' + String(r.action).padEnd(28) + ' صفوف=' + String(r.n).padStart(7) + ' · زيادة=' + String(r.d).padStart(7));
  }
} catch (e) { console.log('  (تعذّر: ' + e.message + ')'); }

// الحدود الزمنية: اللي هيفضل واللي هيتشال
try {
  const kept = db.prepare("SELECT MIN(at) a, MAX(at) b FROM audit WHERE id IN (SELECT MIN(id) FROM audit WHERE action=? GROUP BY code, detail)").get(ACTION) || {};
  const gone = db.prepare("SELECT MIN(at) a, MAX(at) b FROM audit WHERE action=? AND id NOT IN (SELECT MIN(id) FROM audit WHERE action=? GROUP BY code, detail)").get(ACTION, ACTION) || {};
  console.log('\nاللي هيفضل: من ' + (kept.a || '—') + ' إلى ' + (kept.b || '—'));
  console.log('اللي هيتشال: من ' + (gone.a || '—') + ' إلى ' + (gone.b || '—'));
} catch (e) { console.log('(تعذّر حساب الحدود: ' + e.message + ')'); }

console.log('\nأكتر ١٠ بصمات تكرارًا:');
for (const r of db.prepare('SELECT code, COUNT(*) n, substr(detail,1,80) d FROM audit WHERE action=? GROUP BY code, detail ORDER BY n DESC LIMIT 10').all(ACTION)) {
  console.log('  ' + r.n + ' × ' + r.code + ' :: ' + String(r.d || '').replace(/\s+/g, ' '));
}
console.log('\nSQL للمراجعة (مش بيتنفّذ هنا):');
console.log('  BEGIN;');
console.log('  DELETE FROM audit WHERE action=\'' + ACTION + '\' AND id NOT IN (');
console.log('    SELECT MIN(id) FROM audit WHERE action=\'' + ACTION + '\' GROUP BY code, detail');
console.log('  );');
console.log('  COMMIT;');
console.log('  -- وبعدها: VACUUM; (بياخد وقت ومساحة مؤقتة)');
console.log('\nقبل أي مسح: خد نسخة احتياطية، وقيس الحجم قبل وبعد، وقول لمحمد كام صف هيتشال.');
try { db.close(); } catch (e) { }
