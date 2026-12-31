'use strict';
// test/uj-plan-20-ensure-alter.test.cjs — 2026-12-22 · UJ-PLAN-20
//
// العيب: transportplans.ensure() كان بيعمل CREATE TABLE IF NOT EXISTS بس. الجدول اللي اتولد
// على نسخة أقدم من الموديول (من غير est_* · permit_* · share_token · parent_id · template_id…)
// كان يفضل ناقص للأبد، وأي قراءة أو حفظ عليه يفشل بـ«no such column».
// الإصلاح: ensure() بيقارن أعمدة الجدول الفعلية بالمطلوبة ويضيف الناقص بـALTER TABLE.
//
// بيفشل على الكود القديم (مفيش ALTER) وبينجح على الجديد.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const TP = require(path.join(ROOT, 'transportplans'));

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const cols = (db) => new Set(db.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((r) => r.name));

// جدول بالشكل القديم: الأعمدة الأساسية بس
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE transport_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_code TEXT NOT NULL,
  from_place TEXT NOT NULL, to_place TEXT NOT NULL,
  cargo TEXT,
  status TEXT NOT NULL,
  created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
)`);
db.exec("CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT, truck_type TEXT, tons REAL, trucks_needed INTEGER, status TEXT, source TEXT, notes TEXT, date TEXT)");
db.prepare('INSERT INTO transport_plans (party_code, from_place, to_place, status, created_at, updated_at) VALUES (?,?,?,?,?,?)').run('CL01', 'القاهرة', 'الإسكندرية', 'نشطة', '2026-12-01', '2026-12-01');

const before = cols(db);
ok(!before.has('est_price'), 'قبل الإصلاح: الجدول القديم ناقص est_price', [...before].join(','));
ok(!before.has('share_token'), 'قبل الإصلاح: ناقص share_token');

const added = [];
const p = TP.create({
  db,
  now: () => '2026-12-22T06:00:00Z',
  settings: () => ({}),
  audit: (by, action, entity, id, detail) => added.push({ by, action, id, detail }),
});
p.ensure();

const after = cols(db);
const want = ['name', 'cargo_type', 'cargo', 'truck_type', 'tons', 'pallets', 'trucks_count', 'frequency', 'next_date', 'end_date',
  'permit_req', 'permit_exp', 'notes', 'est_price', 'est_per_ton', 'est_km', 'est_cur', 'est_at', 'est_note',
  'share_token', 'locked', 'parent_id', 'template_id', 'created_by'];
const missing = want.filter((c) => !after.has(c));
ok(missing.length === 0, 'بعد ensure(): كل الأعمدة المطلوبة موجودة', missing.join(','));

// الحفظ بالعمود الجديد شغال (ده اللي كان بيرمي no such column)
let saved = null;
try {
  db.prepare("UPDATE transport_plans SET est_price=?, est_cur=?, est_at=?, locked=? WHERE party_code=?").run(1500, 'EGP', '2026-12-22T06:00:00Z', 0, 'CL01');
  saved = db.prepare('SELECT est_price, est_cur, locked FROM transport_plans WHERE party_code=?').get('CL01');
} catch (e) { saved = { error: e.message }; }
ok(saved && saved.est_price === 1500 && saved.est_cur === 'EGP', 'الكتابة في العمود الجديد شغالة', JSON.stringify(saved));

// الفريد على share_token بقى index
const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='ux_tp_share'").get();
ok(!!idx, 'فيه index فريد على share_token');

// التشغيل التاني آمن (idempotent)
let second = null;
try { p.ensure(); second = 'ok'; } catch (e) { second = 'ERR ' + e.message; }
ok(second === 'ok', 'ensure() تاني مرة آمن', second);

// الأثر اتسجل
ok(added.some((a) => a.action === 'transport_plans_alter'), 'التغيير مسجّل في التدقيق', JSON.stringify(added.slice(0, 2)));

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
