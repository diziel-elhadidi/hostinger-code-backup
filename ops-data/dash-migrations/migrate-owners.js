'use strict';
// ترحيل توزيع المسؤولين (2026-12-11) — قرار محمد عبر Main.
// القواعد: 33 بند CH- ملكهم يفضل المالك والوكيل يتسجل في عمود المنفّذ (kind=executor).
// الـ26 صف «وكيل النشر → وكيل التطبيق»: عمود السبب حاكم — 20 يفضلوا على النشر، 6 يتنقلوا للتطبيق.
// الحالة وlegacy_no_review ما بيتلمسوش. كل حركة ليها صف حدث بالسبب.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');

const arg = {};
for (let i = 2; i < process.argv.length; i += 2) arg[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const DRY = process.argv.includes('--dry');
const ACTOR = 'agent-01M81FT679Y5SPGTEDGHJGT5NW';

const STAY_APP = new Set(['LOG-067', 'LOG-068', 'LOG-070', 'LOG-087', 'LOG-088', 'LOG-090']);   // يتنقلوا للتطبيق
const KEEP_PUB = new Set(['DEV-102','DEV-133', 'DEV-134', 'DEV-135', 'DEV-136', 'DEV-137', 'DEV-138', 'DEV-139', 'DEV-140', 'DEV-192',
  'LOG-061', 'LOG-062', 'LOG-063', 'LOG-064', 'LOG-066', 'LOG-078', 'LOG-082', 'LOG-083', 'LOG-084', 'LOG-085', 'LOG-086']);   // يفضلوا على النشر
const EXPECT_MAIN = { 'المالك': 183, 'كلود': 161, 'وكيل النشر والتشغيل': 80, 'وكيل التطبيق': 36, 'وكيل القانون والعقود': 35, 'وكيل التوثيق والمعايير': 35, 'وكيل الأمن والجهات الخارجية': 32, 'غرفة العمليات': 32 };

function parseCsv(text) {
  const rows = []; let cur = [], f = '', q = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (f !== '' || cur.length) { cur.push(f); rows.push(cur); cur = []; f = ''; } if (c === '\r' && text[i + 1] === '\n') i++; }
    else f += c;
  }
  if (f !== '' || cur.length) { cur.push(f); rows.push(cur); }
  const head = rows.shift().map((s) => s.trim());
  return rows.filter((r) => r.length >= 4).map((r) => { const o = {}; head.forEach((h, i) => { o[h] = (r[i] || '').trim(); }); return o; });
}

const csv = parseCsv(fs.readFileSync(arg.csv, 'utf8'));
const db = new DatabaseSync(arg.db);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
const items = db.prepare('SELECT code,owner,status,legacy_no_review FROM dash_items').all();
const byCode = new Map(items.map((i) => [i.code, i]));

const problems = [];
const seen = new Set();
const moves = [];      // owner change
const execs = [];      // executor record
const skips = [];
for (const r of csv) {
  const code = r['رقم البند'], old = r['المسؤول القديم'], nw = r['المسؤول الجديد'], why = r['السبب'] || '';
  if (!code) continue;
  if (seen.has(code)) problems.push('مكرر في الملف: ' + code);
  seen.add(code);
  const it = byCode.get(code);
  if (!it) { problems.push('مش موجود في الـDB: ' + code); continue; }
  if (it.owner !== old) { problems.push('المسؤول الحالي مش مطابق: ' + code + ' DB=' + it.owner + ' CSV=' + old); continue; }
  if (code.startsWith('CH-')) { execs.push({ code, agent: nw, why }); continue; }
  if (KEEP_PUB.has(code)) { skips.push({ code, why: 'يفضل على النشر (عمود السبب)' }); continue; }
  moves.push({ code, from: old, to: nw, why });
}

// حساب التوزيع النهائي قبل أي كتابة
const final = {};
for (const i of items) final[i.owner] = (final[i.owner] || 0) + 1;
for (const m of moves) { final[m.from]--; final[m.to] = (final[m.to] || 0) + 1; }
const EXPECT = { 'المالك': 183, 'كلود': 160, 'وكيل النشر والتشغيل': 80, 'وكيل التطبيق': 37, 'وكيل القانون والعقود': 35, 'وكيل التوثيق والمعايير': 35, 'وكيل الأمن والجهات الخارجية': 32, 'غرفة العمليات': 32 };   // مع استثناء DEV-102 (يفضل على وكيل التطبيق)
const norm = (o) => { const x = {}; Object.keys(o).forEach((k) => { if (o[k]) x[k] = o[k]; }); return x; };
const fin = norm(final);
const expectOk = Object.keys(EXPECT).every((k) => fin[k] === EXPECT[k]) && Object.keys(fin).length === Object.keys(EXPECT).length;

const report = {
  csv_rows: csv.length, moves: moves.length, execs: execs.length, skips: skips.length,
  problems: problems.slice(0, 20), problems_count: problems.length,
  distribution: fin, expected: EXPECT, expected_main_without_exception: EXPECT_MAIN, distribution_matches: expectOk,
  ch_split: execs.reduce((a, e) => { a[e.agent] = (a[e.agent] || 0) + 1; return a; }, {}),
  events_planned: moves.length + execs.length
};

if (!expectOk || problems.length) { console.log(JSON.stringify(Object.assign(report, { aborted: true }), null, 1)); process.exit(3); }
if (DRY) { console.log(JSON.stringify(Object.assign(report, { dry_run: true }), null, 1)); process.exit(0); }

// نسخة VACUUM INTO
const snapDir = process.env.HOME + '/backups/appdb-owners-20261211';
fs.mkdirSync(snapDir, { recursive: true });
const snap = snapDir + '/app.db.before-owners';
if (!fs.existsSync(snap)) { db.exec("VACUUM INTO '" + snap + "'"); }

const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const statusBefore = new Map(items.map((i) => [i.code, i.status]));

// 1) عمود المنفّذ + CHECK يقبل «كلود» (إعادة بناء الجدول)
const hasExec = db.prepare("PRAGMA table_info('dash_items')").all().some((c) => c.name === 'executor');
const ownerCheck = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='dash_items'").get().sql;
const needsClaude = !/كلود/.test(ownerCheck);

db.exec('PRAGMA foreign_keys=OFF');
db.exec('BEGIN IMMEDIATE');
try {
  if (needsClaude || !hasExec) {
    db.exec('DROP TRIGGER IF EXISTS dash_items_ev_ins');
    db.exec('DROP TRIGGER IF EXISTS dash_items_ev_upd');
    db.exec('DROP TRIGGER IF EXISTS dash_items_legacy_off');
    db.exec('DROP TRIGGER IF EXISTS dash_items_ev_del');
    const ddl = ownerCheck
      .replace(/CREATE TABLE (IF NOT EXISTS )?"?dash_items"?/i, 'CREATE TABLE dash_items_v2')
      .replace(/,\s*\n?\s*CHECK \(status <> 'خلص'[^)]*\)\s*\)\s*$/m, ",\n  executor TEXT NOT NULL DEFAULT ''\n)");
    // نبني الجدول الجديد بالكامل من نسخة معدّلة، مع CHECK للمسؤول يقبل كلود
    const cols = db.prepare("PRAGMA table_info('dash_items')").all().map((c) => c.name);
    const newDdl = `CREATE TABLE dash_items_v2 (
  code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('شغال','مفتوح','موقوف على طرف خارجي','موقوف على قرار محمد','خلص')),
  owner TEXT NOT NULL CHECK (owner IN ('المالك','كلود','وكيل التطبيق','وكيل النشر والتشغيل','غرفة العمليات','وكيل التوثيق والمعايير','وكيل القانون والعقود','وكيل الأمن والجهات الخارجية')),
  evidence_url TEXT NOT NULL DEFAULT '',
  evidence_opened TEXT NOT NULL DEFAULT '',
  standard_code TEXT NOT NULL DEFAULT '',
  source_note TEXT NOT NULL DEFAULT '',
  needed TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0,1)),
  last_update TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_evidence TEXT,
  legacy_no_review INTEGER NOT NULL DEFAULT 0 CHECK (legacy_no_review IN (0,1)),
  executor TEXT NOT NULL DEFAULT '',
  has_link INTEGER GENERATED ALWAYS AS (CASE WHEN evidence_url LIKE 'http%' THEN 1 ELSE 0 END) VIRTUAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (status <> 'خلص' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_evidence IS NOT NULL) OR legacy_no_review = 1)
)`;
    db.exec(newDdl);
    const plain = cols.filter((c) => c !== 'has_link');
    db.exec(`INSERT INTO dash_items_v2 (${plain.join(',')}) SELECT ${plain.join(',')} FROM dash_items`);
    db.exec('DROP TABLE dash_items');
    db.exec('ALTER TABLE dash_items_v2 RENAME TO dash_items');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_status ON dash_items(status)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_owner ON dash_items(owner)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_dash_items_ext ON dash_items(is_external)');
    const trig = fs.readFileSync(arg.triggers, 'utf8');
    db.exec(trig);
  }

  // 2) الحركات + الأحداث
  const upOwner = db.prepare('UPDATE dash_items SET owner=?, updated_at=? WHERE code=?');
  const upExec = db.prepare('UPDATE dash_items SET executor=?, updated_at=? WHERE code=?');
  const ev = db.prepare('INSERT INTO dash_events (at,item_code,kind,field,from_value,to_value,actor,note) VALUES (?,?,?,?,?,?,?,?)');
  for (const m of moves) {
    upOwner.run(m.to, now, m.code);
    ev.run(now, m.code, 'owner', 'owner', m.from, m.to, ACTOR, m.why.slice(0, 500));
  }
  for (const e of execs) {
    upExec.run(e.agent, now, e.code);
    ev.run(now, e.code, 'executor', 'executor', null, e.agent, ACTOR, e.why.slice(0, 500));
  }
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  console.log(JSON.stringify({ aborted: true, error: String(err && err.message || err) }, null, 1));
  process.exit(4);
}
db.exec('PRAGMA foreign_keys=ON');

// 3) التحقق بعد التنفيذ
const after = db.prepare('SELECT owner, count(*) c FROM dash_items GROUP BY owner ORDER BY c DESC').all();
const dist = {}; after.forEach((r) => { dist[r.owner] = r.c; });
const total = db.prepare('SELECT count(*) c FROM dash_items').get().c;
const evOwner = db.prepare("SELECT count(*) c FROM dash_events WHERE kind='owner' AND actor=?").get(ACTOR).c;
const evExec = db.prepare("SELECT count(*) c FROM dash_events WHERE kind='executor' AND actor=?").get(ACTOR).c;
const changed = db.prepare('SELECT code,status FROM dash_items').all().filter((r) => statusBefore.get(r.code) !== r.status);
const legacy = db.prepare('SELECT count(*) c FROM dash_items WHERE legacy_no_review=1').get().c;
const execFilled = db.prepare("SELECT count(*) c FROM dash_items WHERE executor<>''").get().c;
console.log(JSON.stringify({
  done: true, snapshot: snap, total, distribution: dist,
  matches_expected: Object.keys(EXPECT).every((k) => dist[k] === EXPECT[k]),
  events: { owner: evOwner, executor: evExec, total: evOwner + evExec },
  status_changed_rows: changed.length, legacy_no_review: legacy, executor_filled: execFilled,
  integrity: db.prepare('PRAGMA integrity_check').get()
}, null, 1));
