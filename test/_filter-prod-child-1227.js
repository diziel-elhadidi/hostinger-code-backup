'use strict';
// مساعد للتيست filter-prod-behavior-1227: بيتشغّل في عملية ابن عشان FORCE_TEST_FILTER يبقى غير مضبوط
// (run-all بيجبره على 0 للدريل، والفلتر بيتكاش جوه العملية). بيطبع JSON على stdout.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const DIR = process.env.DZ_FILTER_CHILD_DIR || path.join(os.homedir(), '.dz-filter-child-1227');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
delete process.env.FORCE_TEST_FILTER;

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { } } };
} catch (e) { }
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } };
} catch (e) { }

const D = require('../db');
D.ensureTestColumns();

const TABLES = ['operations', 'invoices', 'ledger', 'gl_entries', 'bols', 'custody', 'expenses', 'parties', 'offers'];
const out = { filterOn: D.testFilterOn(), tables: {}, insertHide: null, rowid: {} };

for (const t of TABLES) {
  try {
    const before = D.testFilterStats().filtered;
    let rows = 0, err = null;
    try { rows = D.db.prepare('SELECT count(*) c FROM "' + t + '"').get().c; } catch (e) { err = e.message; }
    const after = D.testFilterStats().filtered;
    out.tables[t] = { filtered: after > before, rows, err };
  } catch (e) {
    out.tables[t] = { filtered: false, err: String(e && e.message) };
  }
  try {
    const r = D.db.prepare('SELECT count(*) c FROM "' + t + '" ORDER BY rowid DESC LIMIT 1').get();
    out.rowid[t] = { ok: true, c: r && r.c };
  } catch (e) {
    out.rowid[t] = { ok: false, err: String(e && e.message) };
  }
}

// إثبات كامل على جدول واحد: صف is_test=1 لازم يختفي، وصف is_test=0 يفضل
try {
  const code = 'FLTTEST-' + Date.now();
  D.db.prepare('INSERT INTO parties (code,name,type,is_test) VALUES (?,?,?,1)').run(code, 'فلتر تجريبي', 'عميل');
  D.db.prepare('INSERT INTO parties (code,name,type,is_test) VALUES (?,?,?,0)').run(code + '-REAL', 'فلتر حقيقي', 'عميل');
  const seen = D.db.prepare('SELECT code FROM parties WHERE code LIKE ?').all('FLTTEST-%').map((r) => r.code);
  out.insertHide = { visible: seen, testRowHidden: !seen.includes(code), realRowVisible: seen.includes(code + '-REAL') };
} catch (e) {
  out.insertHide = { error: String(e && e.message) };
}

// apps.js:40 — في الدريل الجدول مفيهوش is_test (مش من TEST_ENTITIES)، وفي برود فيه.
// التغطية دي بتضيف العمود زي برود وبتقيس المسار الحقيقي: ORDER BY rowid + إخفاء الصف التجريبي.
try {
  const cols = D.db.prepare('PRAGMA table_info("apps")').all().map((c) => c.name);
  if (!cols.includes('is_test')) D.db.prepare('ALTER TABLE apps ADD COLUMN is_test INTEGER DEFAULT 0').run();
  const k = 'FLTTESTAPP-' + Date.now();
  D.db.prepare('INSERT INTO apps (key,name,status,is_test) VALUES (?,?,?,1)').run(k, 'تطبيق تجريبي', 'نشط');
  D.db.prepare('INSERT INTO apps (key,name,status,is_test) VALUES (?,?,?,0)').run(k + '-REAL', 'تطبيق حقيقي', 'نشط');
  const rows = D.db.prepare('SELECT key FROM apps ORDER BY rowid').all().map((r) => r.key);
  out.apps = { ok: true, testRowHidden: !rows.includes(k), realRowVisible: rows.includes(k + '-REAL') };
} catch (e) {
  out.apps = { ok: false, error: String(e && e.message).slice(0, 140) };
}

console.log(JSON.stringify(out));
