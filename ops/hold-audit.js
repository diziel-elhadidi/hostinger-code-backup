'use strict';
// ops/hold-audit.js — الإشعارات المحبوسة في مواعيد الصمت: بتتحرر ولا بتقعد للأبد؟ (٢٢ ديسمبر)
//
// السؤال اللي بيحدد لو المؤقّت شغال على برود:
//   لو «releasable_now» رقم كبير — يعني الإشعارات اللي خلص وقت صمتها لسه محبوسة،
//   ومؤقّت الإطلاق (notify.startPolicyTimer → releaseHeld كل ٥ دقايق) مش شغال على السيرفر.
//   ده عيب مش إحصائية.
//
// قراءة بس على نسخة من القاعدة (readOnly). مابيكتبش ولا بيحرّر أي إشعار.
//   node ops/hold-audit.js <path-to-app.db> [--json]
// الخروج: 0 سليم · 1 فيه حبس متراكم (المؤقّت مش شغال) · 2 تعذر الفحص.
const fs = require('node:fs');
const path = require('node:path');

// الحد اللي بعده نقول «المؤقّت مش شغال»: المؤقّت بيلف كل ٥ دقايق، فأي تراكم أكبر من كده
// مش طبيعي لو الإشعارات المحبوسة كتير.
const STUCK_MIN = 1;

function audit(db, now) {
  const out = { at: new Date(Number(now || Date.now())).toISOString(), holds: null, oldest: null, timers: {} };
  let has = false;
  try { has = db.prepare("SELECT name FROM pragma_table_info('notifications') WHERE name='hold_until'").get() ? true : false; } catch (e) { has = false; }
  if (!has) return Object.assign(out, { error: 'مفيش عمود hold_until — سياسة مواعيد الصمت مش متسطّبة' });

  const q = "SELECT COUNT(*) AS total_held, SUM(CASE WHEN hold_until <= datetime('now') THEN 1 ELSE 0 END) AS releasable_now, SUM(CASE WHEN hold_until > datetime('now') THEN 1 ELSE 0 END) AS waiting FROM notifications WHERE hold_until IS NOT NULL";
  const r = db.prepare(q).get() || {};
  out.holds = { total_held: Number(r.total_held || 0), releasable_now: Number(r.releasable_now || 0), waiting: Number(r.waiting || 0) };
  try {
    const o = db.prepare("SELECT MIN(hold_until) AS oldest FROM notifications WHERE hold_until IS NOT NULL AND hold_until <= datetime('now')").get();
    out.oldest = (o && o.oldest) || null;
  } catch (e) { out.oldest = null; }

  // أثر المؤقّتات التانية: آخر صف في action_log لكل نوع تشغيل دوري
  try {
    for (const a of ['backup_auto_attempt', 'fin_audit_tick', 'img_retention_run', 'served_db_copy', 'transport_plans_daily']) {
      const row = db.prepare("SELECT at FROM action_log WHERE action=? ORDER BY id DESC LIMIT 1").get(a);
      out.timers[a] = (row && row.at) || null;
    }
  } catch (e) { out.timers.error = String((e && e.message) || e).slice(0, 120); }

  // تشخيص
  if (out.holds.releasable_now >= STUCK_MIN) out.verdict = 'STUCK — الإشعارات اللي خلص وقت صمتها لسه محبوسة (المؤقّت مش شغال على السيرفر)';
  else if (out.holds.waiting > 0) out.verdict = 'OK — الحبوس كلها لسه جوه نافذة الصمت';
  else out.verdict = 'OK — مفيش حبوس';
  return out;
}

if (require.main === module) {
  const dbPath = process.argv[2];
  if (!dbPath) { console.error('لازم مسار قاعدة البيانات كأول وسيط'); process.exit(2); }
  const abs = path.resolve(dbPath);
  if (!fs.existsSync(abs)) { console.error('مفيش ملف قاعدة في: ' + abs); process.exit(2); }
  const { DatabaseSync } = require('node:sqlite');
  let db = null;
  try { db = new DatabaseSync(abs, { readOnly: true }); } catch (e) { console.error('تعذر فتح القاعدة: ' + ((e && e.message) || e)); process.exit(2); }
  const r = audit(db);
  if (process.argv.indexOf('--json') > 0) { console.log(JSON.stringify(r, null, 2)); process.exit(r.holds && r.holds.releasable_now >= STUCK_MIN ? 1 : 0); }
  console.log('قاعدة البيانات: ' + abs + ' (قراءة بس)');
  if (r.error) { console.log(r.error); process.exit(0); }
  console.log('محبوس: ' + r.holds.total_held + ' · جاهز للتحرير دلوقتي: ' + r.holds.releasable_now + ' · لسه في النافذة: ' + r.holds.waiting);
  if (r.oldest) console.log('أقدم واحد خلص وقته: ' + r.oldest);
  console.log('آخر أثر للمؤقّتات: ' + JSON.stringify(r.timers));
  console.log('الحكم: ' + r.verdict);
  process.exit(r.holds.releasable_now >= STUCK_MIN ? 1 : 0);
}

module.exports = { audit, STUCK_MIN };
