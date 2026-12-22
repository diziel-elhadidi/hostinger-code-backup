'use strict';
// ============================================================================
// _stubdb.js — تشغيل موديول على قاعدة SQLite في الذاكرة (من غير DATA_DIR ومن غير حارس البيئة)
//
// ليه: db.js بيرفض أي DATA_DIR تحت /tmp (ops/tmpguard.js) إلا في الـCI، وenvguard.js بيمنع أي
// مجلد مش معروف. الاختبارات اللي بتشغّل السيرفر كامل (_portal1217) بتتقفل في البيئة دي.
// الحل هنا: بنحقن بديل لـ'../db' و'../notify' في require.cache قبل تحميل الموديول، فالموديول
// بيتحمّل زي ما هو في البرود بالحرف، والفرق الوحيد إن القاعدة في الذاكرة والإشعارات متسجلة.
// الاختبار بكده بيختبر **منطق الموديول** (شروط، فلاتر، مسارات، كتابة) مش حارس البيئة.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

function makeDb(opts) {
  const o = opts || {};
  const db = new DatabaseSync(':memory:');
  const settings = Object.assign({}, o.settings || {});
  const auditLog = [];
  const notes = [];
  const inserts = [];
  let seq = 0;

  const tableExists = (e) => !!db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name=?").get(String(e));
  const colsOf = (e) => db.prepare('PRAGMA table_info("' + String(e).replace(/"/g, '') + '")').all().map((c) => c.name);

  const D = {
    db,
    DATA_DIR: '/tmp/stub',
    _audit: auditLog,
    _notes: notes,
    _inserts: inserts,
    _settings: settings,
    now: () => new Date().toISOString(),
    today: () => new Date().toISOString().slice(0, 10),
    audit: (u, a, e, c, x) => { auditLog.push({ u, a, e, c, x }); },
    bump: () => { },
    noTest: () => '',
    withTest: (fn) => fn(),
    isTestEnv: () => true,
    getSettings: () => settings,
    setSetting: (k, v) => { settings[k] = v; },
    getRow: (e, code) => { try { return db.prepare('SELECT * FROM "' + e + '" WHERE code=?').get(String(code)) || null; } catch (err) { return null; } },
    insert: (e, obj, u) => {
      const src = Object.assign({}, obj || {});
      for (const k of Object.keys(src)) if (src[k] === undefined) delete src[k];
      if (!tableExists(e)) {
        const defs = Object.keys(src).map((c) => '"' + c + '"').join(', ');
        db.exec('CREATE TABLE "' + e + '" (code TEXT PRIMARY KEY' + (defs ? ', ' + defs : '') + ')');
      }
      const have = new Set(colsOf(e));
      for (const c of Object.keys(src)) if (!have.has(c)) db.exec('ALTER TABLE "' + e + '" ADD COLUMN "' + c + '"');
      const prefix = e === 'offers' ? 'ORD' : (e === 'tenders' ? 'TN' : String(e).slice(0, 3).toUpperCase());
      const code = prefix + '-STUB-' + (++seq);
      const cols = ['code'].concat(Object.keys(src));
      const vals = [code].concat(Object.keys(src).map((c) => src[c]));
      db.prepare('INSERT INTO "' + e + '" (' + cols.map((c) => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...vals);
      inserts.push({ entity: e, code, row: Object.assign({ code }, src), user: u || null });
      return code;
    },
    update: (e, code, patch, u) => {
      const have = new Set(colsOf(e));
      for (const c of Object.keys(patch || {})) if (!have.has(c)) db.exec('ALTER TABLE "' + e + '" ADD COLUMN "' + c + '"');
      const keys = Object.keys(patch || {});
      if (keys.length) db.prepare('UPDATE "' + e + '" SET ' + keys.map((c) => '"' + c + '"=?').join(',') + ' WHERE code=?').run(...keys.map((c) => patch[c]), String(code));
      return D.getRow(e, code);
    },
    remove: () => 0,
    tx: (fn) => fn(),
    allRows: (e) => { try { return db.prepare('SELECT * FROM "' + e + '"').all(); } catch (err) { return []; } },
  };

  // 2026-12-22: الستب لازم يطابق سطح db.js — bol.js/insure.js بينادوا D.isTestVal وده كان ناقص،
  // فالتلات تيستات كانت بترمي TypeError بدل ما تعدّي أو تفشل بسبب حقيقي.
  D.isTestVal = (v) => v === true || Number(v) === 1;
  D.isTestEnv = () => false;
  D.isTestRow = (r) => !!(r && (r.is_test === true || Number(r.is_test) === 1));
  D.hasTestCol = () => false;

  const notify = {
    _notes: notes,
    notify: (ids, n) => { notes.push({ ids: (ids || []).slice(), n: n || {} }); return (ids || []).length; },
    staff: (roles) => (roles || []).map((r, i) => 1000 + i),
    party: () => [5001],
    safe: (fn) => { try { return fn(); } catch (e) { return null; } },
    offerTask: () => 0,
    EVENTS: {},
  };
  return { D, notify, notes, audit: auditLog, inserts, settings };
}

function stub(modPath, exports) {
  const p = require.resolve(modPath);
  require.cache[p] = { id: p, filename: p, loaded: true, exports, children: [], paths: [] };
}

// install(opts) → { D, notify, notes, audit, inserts, settings, load(path) }
function install(opts) {
  const env = makeDb(opts);
  stub('../db', env.D);
  stub('../notify', env.notify);
  return Object.assign(env, {
    load: (p) => require(p),
  });
}

// عدّاد اختبار موحّد: ok(شرط، اسم، القيمة اللي اتشافت)
function runner() {
  let fails = 0;
  const ok = (c, m, got) => { if (!c) { fails++; console.log('✗ ' + m + (got !== undefined ? ' — ' + JSON.stringify(got) : '')); } else console.log('✓ ' + m); };
  return {
    ok,
    done(label) {
      if (fails) { console.log('\nFAIL ' + fails + ' — ' + label); process.exit(1); }
      console.log('\nOK — ' + label);
      process.exit(0);
    },
  };
}

module.exports = { install, makeDb, runner, stub };
