'use strict';
// monitor/incidents.js — سجل الأعطال ومسار الإصلاح (بند 388: إصلاح العطل المؤثر أقل من ساعتين).
// دورة الحياة: فتح (opened) → استلام (ack) → إصلاح جاري (repair) → إغلاق (resolved)،
// ووقت الإصلاح (MTTR) بيتقاس من لحظة الفتح لحد الإغلاق، والهدف ١٢٠ دقيقة.
const MTTR_TARGET_MIN = 120;

// مسار الإصلاح: كل فحص بيفشل ليه خطوات مرتّبة — نفس الخطوات في docs/RUNBOOK-INCIDENTS.md
const RUNBOOK = {
  db_read: [
    'اتأكد إن مجلد البيانات موجود والقاعدة مش مقفولة: tail -n 20 ops-data/startup.log',
    'لو القاعدة تالفة: استرجع آخر نسخة ليلية سليمة (شاشة النسخ الاحتياطي ← معاينة ← استرجاع).',
    'سجّل سبب العطل في الحادثة قبل الإغلاق.',
  ],
  db_write: [
    'شوف مساحة القرص والكوتة: شاشة فحص الصحة (/api/health?full=1).',
    'لو الرسالة disk quota exceeded: نضّف مجلدات restore-drill-* والنسخ القديمة، وبعدين أعد التشغيل.',
    'لو القاعدة read-only: اتأكد من صلاحيات ملفات ops-data (600 للملفات و700 للمجلدات).',
  ],
  http_health: [
    'شوف آخر إقلاع: tail -n 5 ops-data/startup.log — لو مفيش سطر جديد السيرفر واقف.',
    'أعد التشغيل المفحوص: bash tools/restart-verified.sh dashboard.',
    'لو رجع 503: اقرأ سبب الفحص الفاشل من /api/health?full=1 بجلسة أدمن.',
  ],
  http_page: [
    'شوف صلاحيات .htaccess (لازم 644) — 600 بيوقع الموقع كله: ops/deploy-guarded.sh بيصلّحها قبل الإقلاع.',
    'اتأكد إن Passenger شايف التطبيق: restart-verified.sh واقرأ startup.log.',
  ],
  http_api_guard: [
    'ده خطر أمني: API بيرد بيانات من غير جلسة. أوقف الوصول الخارجي للمسار فورًا من hPanel.',
    'راجع آخر تغيير على server.js (git log -3) وارجع آخر نشر لو التغيير هو السبب.',
    'بلّغ المالك في نفس الدقيقة — مفيش انتظار لحد ما الإصلاح يخلص.',
  ],
  backup_fresh: [
    'افتح شاشة النسخ الاحتياطي واتأكد إنها مفعّلة ومفيش فشل مسجّل.',
    'شغّل نسخة الآن، وبعدين اختبار استرجاع (verifyLatest) قبل الإغلاق.',
  ],
  quota: [
    'المستخدم 92 من 102 جيجا: نضّف النسخ المؤقتة (restore-drill-*) والسجلات القديمة.',
    'لو مش كفاية: نقل الأرشيف لمكان تاني بعد التأكد من سلامته (نسخة موثّقة).',
  ],
};

function ensure(D) {
  D.db.exec(`CREATE TABLE IF NOT EXISTS ops_incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    opened_at TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'critical',
    title TEXT NOT NULL,
    failed TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    ack_at TEXT, ack_by TEXT,
    repair_at TEXT, repair_by TEXT,
    resolved_at TEXT, resolved_by TEXT,
    mttr_minutes REAL,
    note TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ops_incidents_status ON ops_incidents(status, opened_at)');
}

function list(D, status) {
  ensure(D);
  if (status) return D.db.prepare('SELECT * FROM ops_incidents WHERE status=? ORDER BY id DESC LIMIT 50').all(status);
  return D.db.prepare('SELECT * FROM ops_incidents ORDER BY id DESC LIMIT 50').all();
}

// فتح حادثة — لو فيه حادثة مفتوحة بنفس مجموعة الفحوصات الفاشلة بنرجّعها بدل ما نفتح جديدة
function open(D, opts) {
  const o = opts || {};
  ensure(D);
  const failed = (o.failed || []).slice().sort().join(',');
  const at = o.at || new Date().toISOString();
  const already = D.db.prepare("SELECT * FROM ops_incidents WHERE status<>'resolved' AND failed=? ORDER BY id DESC LIMIT 1").get(failed);
  if (already) return Object.assign({}, already, { existing: true });
  const info = D.db.prepare('INSERT INTO ops_incidents(opened_at, severity, title, failed, status) VALUES(?,?,?,?,?)')
    .run(at, String(o.severity || 'critical'), String(o.title || 'عطل'), failed, 'open');
  return D.db.prepare('SELECT * FROM ops_incidents WHERE id=?').get(Number(info.lastInsertRowid));
}

function ack(D, id, by, at) {
  ensure(D);
  const t = at || new Date().toISOString();
  D.db.prepare("UPDATE ops_incidents SET status='ack', ack_at=?, ack_by=? WHERE id=? AND status='open'").run(t, String(by || 'system'), Number(id));
  return D.db.prepare('SELECT * FROM ops_incidents WHERE id=?').get(Number(id));
}

function startRepair(D, id, by, at) {
  ensure(D);
  const t = at || new Date().toISOString();
  D.db.prepare("UPDATE ops_incidents SET status='repair', repair_at=COALESCE(repair_at,?), repair_by=COALESCE(repair_by,?) WHERE id=? AND status<>'resolved'").run(t, String(by || 'system'), Number(id));
  return D.db.prepare('SELECT * FROM ops_incidents WHERE id=?').get(Number(id));
}

function resolve(D, id, by, at, note) {
  ensure(D);
  const row = D.db.prepare('SELECT * FROM ops_incidents WHERE id=?').get(Number(id));
  if (!row) return null;
  const t = at || new Date().toISOString();
  const mttr = row.resolved_at ? row.mttr_minutes : Math.round(((Date.parse(t) - Date.parse(row.opened_at)) / 60000) * 10) / 10;
  D.db.prepare("UPDATE ops_incidents SET status='resolved', resolved_at=COALESCE(resolved_at,?), resolved_by=COALESCE(resolved_by,?), mttr_minutes=?, note=COALESCE(?,note) WHERE id=?")
    .run(t, String(by || 'system'), mttr, note ? String(note).slice(0, 500) : null, Number(id));
  return D.db.prepare('SELECT * FROM ops_incidents WHERE id=?').get(Number(id));
}

// إحصاء الإصلاح: متوسط وقت الإصلاح، والنسبة اللي اتصلحت في أقل من ساعتين
function stats(D, opts) {
  const o = opts || {};
  ensure(D);
  const days = Number(o.days || 30);
  const now = Number(o.now || Date.now());
  const from = new Date(now - days * 864e5).toISOString();
  const rows = D.db.prepare('SELECT * FROM ops_incidents WHERE opened_at >= ? ORDER BY id DESC').all(from);
  const done = rows.filter((r) => r.resolved_at && r.mttr_minutes != null);
  const mttrs = done.map((r) => Number(r.mttr_minutes)).sort((a, b) => a - b);
  const avg = mttrs.length ? Math.round((mttrs.reduce((a, b) => a + b, 0) / mttrs.length) * 10) / 10 : null;
  const p90 = mttrs.length ? mttrs[Math.min(mttrs.length - 1, Math.floor(mttrs.length * 0.9))] : null;
  const within = done.filter((r) => Number(r.mttr_minutes) <= MTTR_TARGET_MIN).length;
  const openNow = rows.filter((r) => r.status !== 'resolved');
  const oldestOpen = openNow.length ? openNow.reduce((a, b) => (Date.parse(a.opened_at) <= Date.parse(b.opened_at) ? a : b)) : null;
  return {
    days,
    total: rows.length,
    resolved: done.length,
    open: openNow.length,
    open_over_target: openNow.filter((r) => (now - Date.parse(r.opened_at)) / 60000 > MTTR_TARGET_MIN).length,
    oldest_open_at: oldestOpen ? oldestOpen.opened_at : null,
    avg_mttr_minutes: avg,
    p90_mttr_minutes: p90,
    worst_mttr_minutes: mttrs.length ? mttrs[mttrs.length - 1] : null,
    within_target: within,
    within_target_pct: done.length ? Math.round((within / done.length) * 1000) / 10 : null,
    target_minutes: MTTR_TARGET_MIN,
  };
}

function runbook(failed) {
  const ids = (failed || []).slice().sort();
  return {
    checks: ids.map((id) => ({ check: id, steps: RUNBOOK[id] || ['مفيش خطوات مسجّلة للفحص ده — سجّلها في docs/RUNBOOK-INCIDENTS.md'] })),
    doc: 'docs/RUNBOOK-INCIDENTS.md',
    target_minutes: MTTR_TARGET_MIN,
  };
}

module.exports = { ensure, open, ack, startRepair, resolve, stats, list, runbook, RUNBOOK, MTTR_TARGET_MIN };
