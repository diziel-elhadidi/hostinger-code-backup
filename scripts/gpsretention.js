// النسخة المرجعية هنا. النسخة اللي الـcron بيشغلها لسه في .cagefs/tmp لحد ما تتغيّر من hPanel.
// gpsretention.js — 2026-12-18 (قرار محمد): نقاط التتبع تتشطب بعد 90 يوم.
// الاستثناء: النقاط المرتبطة بنقلة لسه مفتوحة، أو بنقلة عليها نزاع/عجز مسجل، ما تتمسحش حتى لو عدّت 90 يوم.
// كل تشغيل بيتسجل في retention_runs (كام صف اتمسح، الحد، وقت التشغيل) — الوعد لازم يبقى قابل للإثبات.
const DAYS = 90;
const MS = 86400000;

// النقلة تعتبر مقفولة لو حالتها واحدة من دول. أي حالة تانية = مفتوحة (نحتفظ بالنقاط).
const CLOSED_OP = ['تم التسليم', 'مقفلة مالياً', 'ملغاة', 'ملغى', 'مرفوض'];

function ensure(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS retention_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    cutoff_ms INTEGER NOT NULL,
    deleted INTEGER NOT NULL,
    kept INTEGER NOT NULL DEFAULT 0,
    at TEXT NOT NULL,
    note TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS retention_runs_kind_at ON retention_runs(kind, at)');
}

function openOps(db) {
  // أكواد النقلات المفتوحة + اللي عليها عجز مسجل (نزاع) — دي محمية من المسح
  const set = new Set();
  try {
    // TEST-FILTER: سكربت احتفاظ — بيمسح كل النقاط الأقدم من 90 يوم، ومفيش معنى لفلتر is_test هنا
    const rows = db.prepare('SELECT code, status FROM operations').all();
    for (const r of rows) if (CLOSED_OP.indexOf(String(r.status || '')) < 0) set.add(String(r.code));
  } catch (e) { /* لو الجدول مش موجود، منمسحش حاجة */ return null; }
  try {
    for (const r of db.prepare('SELECT DISTINCT operation FROM shortages WHERE operation IS NOT NULL').all()) {
      if (r.operation) set.add(String(r.operation));   // أي عجز مسجل = نزاع محتمل، بنحتفظ
    }
  } catch (e) { /* مفيش جدول عجز */ }
  return set;
}

function run(db, opts) {
  opts = opts || {};
  // DEF-397: المدة من الإعداد (gpskeep) — نفس المصدر اللي track.js بيقراه. opts.days بتفضل تسبق (للتجارب)
  let _cfgDays = DAYS;
  try { _cfgDays = require('../gpskeep').days(); } catch (e) { _cfgDays = DAYS; }
  const days = opts.days == null ? _cfgDays : +opts.days;
  const cutoff = Date.now() - days * MS;
  const out = { days: days, cutoff: new Date(cutoff).toISOString(), track_points: 0, device_locs: 0, kept: 0 };
  ensure(db);
  const open = openOps(db);
  if (open === null) { out.note = 'operations مش موجود — مفيش مسح'; return out; }

  // 1) نقاط التتبع المرتبطة برحلة: بنمسح اللي رحلته مقفولة ومفيش عليها عجز
  let pts = [];
  try { pts = db.prepare('SELECT id, operation FROM track_points WHERE ts < ?').all(cutoff); } catch (e) { pts = []; }
  const del = [];
  for (const p of pts) { if (open.has(String(p.operation))) out.kept++; else del.push(p.id); }
  if (del.length) {
    const stmt = db.prepare('DELETE FROM track_points WHERE id = ?');
    db.exec('BEGIN');
    try { for (const id of del) stmt.run(id); db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { } throw e; }
  }
  out.track_points = del.length;

  // 2) مواقع الأجهزة: مالهاش ربط مباشر بالنقلة، فبنحمي مستخدمين السواقين اللي عليهم نقلة مفتوحة
  const keepUsers = new Set();
  try {
    // TEST-FILTER: نفس السبب — حماية النقاط لمستخدم سواق على نقلة مفتوحة، مش فلتر بيانات
    const rows = db.prepare('SELECT code, user_id FROM drivers WHERE user_id IS NOT NULL').all();
    for (const d of rows) {
      let codes = [];
      try { codes = db.prepare('SELECT code FROM operations WHERE driver = ?').all(String(d.code)).map(x => String(x.code)); } catch (e) { codes = []; }
      if (codes.some(c => open.has(c))) keepUsers.add(Number(d.user_id));
    }
  } catch (e) { /* مفيش جدول سواقين */ }
  let locs = [];
  try { locs = db.prepare('SELECT id, user_id FROM device_locs WHERE ts < ?').all(cutoff); } catch (e) { locs = []; }
  const delLoc = [];
  for (const l of locs) { if (keepUsers.has(Number(l.user_id))) out.kept++; else delLoc.push(l.id); }
  if (delLoc.length) {
    const stmt = db.prepare('DELETE FROM device_locs WHERE id = ?');
    db.exec('BEGIN');
    try { for (const id of delLoc) stmt.run(id); db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { } throw e; }
  }
  out.device_locs = delLoc.length;

  const at = new Date().toISOString();
  db.prepare('INSERT INTO retention_runs(kind, cutoff_ms, deleted, kept, at, note) VALUES(?,?,?,?,?,?)')
    .run('gps', cutoff, out.track_points + out.device_locs, out.kept, at, 'track_points=' + out.track_points + ' device_locs=' + out.device_locs + ' days=' + days);
  out.at = at;
  out.deleted = out.track_points + out.device_locs;
  return out;
}

function lastRun(db) {
  try { ensure(db); return db.prepare('SELECT * FROM retention_runs WHERE kind=? ORDER BY id DESC LIMIT 1').get('gps') || null; } catch (e) { return null; }
}

function start(dbArg) {
  const db = dbArg || require('../db').db;
  try { ensure(db); } catch (e) { }
  const tick = () => { try { const r = run(db); console.log('[gpsretention] ' + JSON.stringify(r)); } catch (e) { console.error('[gpsretention] ' + (e && e.message)); } };
  setTimeout(tick, 90 * 1000).unref();                       // أول تشغيل بعد الإقلاع بشوية
  setInterval(tick, 24 * 3600 * 1000).unref();               // وبعدها كل 24 ساعة
}

module.exports = { run, ensure, start, lastRun, DAYS, CLOSED_OP };
