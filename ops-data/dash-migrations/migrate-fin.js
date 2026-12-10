'use strict';
// خطوة ٣: نقل الـ130 بند المالي للدور التاسع «وكيل الحسابات والتحصيل» (2026-12-11).
// الملكية للحسابات، والتنفيذ يتسجل في عمود المنفّذ (المسؤول القديم).
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const arg = {};
for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const DRY = process.argv.includes('--dry');
const ACTOR = 'agent-01M81FT679Y5SPGTEDGHJGT5NW';
const NEWROLE = 'وكيل الحسابات والتحصيل';
const REASON = 'بند مالي — ملكية وكيل الحسابات والتحصيل';
const TECH = ['كلود', 'وكيل التطبيق', 'وكيل النشر والتشغيل'];
const EXPECT = { 'المالك': 143, 'وكيل الحسابات والتحصيل': 130, 'كلود': 120, 'وكيل النشر والتشغيل': 54, 'وكيل التوثيق والمعايير': 31, 'وكيل الأمن والجهات الخارجية': 29, 'وكيل التطبيق': 30, 'غرفة العمليات': 29, 'وكيل القانون والعقود': 28 };

function parseCsv(text) {
  const rows = []; let cur = [], f = '', q = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (f !== '' || cur.length) { cur.push(f); rows.push(cur); cur = []; f = ''; } if (c === '\r' && text[i + 1] === '\n') i++; }
    else f += c;
  }
  if (f !== '' || cur.length) { cur.push(f); rows.push(cur); }
  const head = rows.shift().map((s) => s.trim());
  return rows.filter((r) => r.length >= 3).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = (r[i] || '').trim(); }); return o; });
}
const a = parseCsv(fs.readFileSync(arg.coll, 'utf8'));
const b = parseCsv(fs.readFileSync(arg.fin, 'utf8'));
const codes = Array.from(new Set(a.concat(b).map((r) => r['رقم البند'] || r['code'] || r['ID']).filter(Boolean)));
const db = new DatabaseSync(arg.db);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
const rows = db.prepare('SELECT code,owner,status,executor FROM dash_items').all();
const byCode = new Map(rows.map((r) => [r.code, r]));
const missing = codes.filter((c) => !byCode.has(c));
if (missing.length) { console.log(JSON.stringify({ aborted: true, missing: missing.slice(0, 10), count: missing.length })); process.exit(3); }

const final = {}; rows.forEach((r) => { final[r.owner] = (final[r.owner] || 0) + 1; });
let moved = 0;
const plan = [];
for (const c of codes) {
  const it = byCode.get(c);
  if (it.owner === NEWROLE) continue;
  final[it.owner]--; final[NEWROLE] = (final[NEWROLE] || 0) + 1;
  plan.push({ code: c, from: it.owner, exec: it.executor || it.owner });
  moved++;
}
const dist = {}; Object.keys(final).forEach((k) => { if (final[k]) dist[k] = final[k]; });
const ok = Object.keys(EXPECT).every((k) => dist[k] === EXPECT[k]) && Object.keys(dist).length === Object.keys(EXPECT).length;
const rep = { financial_codes: codes.length, moves: moved, distribution: dist, expected: EXPECT, matches: ok };
if (!ok) { console.log(JSON.stringify(Object.assign(rep, { aborted: true }), null, 1)); process.exit(3); }
if (DRY) { console.log(JSON.stringify(Object.assign(rep, { dry_run: true }), null, 1)); process.exit(0); }

const snapDir = process.env.HOME + '/backups/appdb-finowners-20261211';
fs.mkdirSync(snapDir, { recursive: true });
const snap = snapDir + '/app.db.before-finowners';
if (!fs.existsSync(snap)) db.exec("VACUUM INTO '" + snap + "'");

const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const statusBefore = new Map(rows.map((r) => [r.code, r.status]));

db.exec('BEGIN IMMEDIATE');
try {
  const ddl = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='dash_items'").get().sql;
  if (!ddl.includes(NEWROLE)) {
    for (const t of ['dash_items_ev_ins', 'dash_items_ev_upd', 'dash_items_legacy_off', 'dash_items_ev_del']) db.exec('DROP TRIGGER IF EXISTS ' + t);
    db.exec(`CREATE TABLE dash_items_v3 (
  code TEXT PRIMARY KEY, title TEXT NOT NULL, section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','خلص')),
  owner TEXT NOT NULL CHECK (owner IN ('المالك','كلود','وكيل الحسابات والتحصيل','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')),
  evidence_url TEXT NOT NULL DEFAULT '', evidence_opened TEXT NOT NULL DEFAULT '', standard_code TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '', needed TEXT NOT NULL DEFAULT '', due_date TEXT NOT NULL DEFAULT '',
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)), last_update TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT, reviewed_at TEXT, review_evidence TEXT,
  legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)),
  executor TEXT NOT NULL DEFAULT '',
  has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
)`);
    const cols = db.prepare("PRAGMA table_info('dash_items')").all().map((c) => c.name).filter((c) => c !== 'has_link');
    db.exec(`INSERT INTO dash_items_v3 (${cols.join(',')}) SELECT ${cols.join(',')} FROM dash_items`);
    db.exec('DROP TABLE dash_items');
    db.exec('ALTER TABLE dash_items_v3 RENAME TO dash_items');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_status ON dash_items(status)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_owner ON dash_items(owner)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_ext ON dash_items(is_external)');
    db.exec(fs.readFileSync(arg.triggers, 'utf8'));
  }
  const up = db.prepare('UPDATE dash_items SET owner=?, executor=?, updated_at=? WHERE code=?');
  const ev = db.prepare('INSERT INTO dash_events (at,item_code,kind,field,from_value,to_value,actor,note) VALUES (?,?,?,?,?,?,?,?)');
  for (const p of plan) {
    up.run(NEWROLE, p.exec, now, p.code);
    ev.run(now, p.code, 'owner', 'owner', p.from, NEWROLE, ACTOR, REASON + (TECH.includes(p.from) ? ' · المنفّذ: ' + p.from : ''));
  }
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); console.log(JSON.stringify({ aborted: true, error: String(e && e.message || e) }, null, 1)); process.exit(4); }

const dist2 = {}; db.prepare('SELECT owner,count(*) c FROM dash_items GROUP BY owner ORDER BY c DESC').all().forEach((r) => { dist2[r.owner] = r.c; });
const changed = db.prepare('SELECT code,status FROM dash_items').all().filter((r) => statusBefore.get(r.code) !== r.status);
const finNoExec = db.prepare('SELECT count(*) c FROM dash_items WHERE owner=? AND executor=?').get(NEWROLE, '').c;
console.log(JSON.stringify({
  done: true, snapshot: snap, financial: codes.length, moves: moved, distribution: dist2,
  matches_expected: Object.keys(EXPECT).every((k) => dist2[k] === EXPECT[k]),
  events_financial: db.prepare("SELECT count(*) c FROM dash_events WHERE note LIKE ?").get('بند مالي%').c,
  events_total: db.prepare('SELECT count(*) c FROM dash_events').get().c,
  status_changed: changed.length, financial_without_executor: finNoExec,
  executor_filled_total: db.prepare("SELECT count(*) c FROM dash_items WHERE executor<>''").get().c,
  legacy: db.prepare('SELECT count(*) c FROM dash_items WHERE legacy_no_review=1').get().c,
  integrity: db.prepare('PRAGMA integrity_check').get()
}, null, 1));
