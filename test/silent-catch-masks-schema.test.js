'use strict';
// test/silent-catch-masks-schema.test.js — SILENT-CATCH-MASKS-SCHEMA (2026-12-25)
//
// العيب: قراءات كتير بتحط `try { SELECT } catch { return null }`. لو الجدول/العمود
// مش موجود، الخطأ بيتحوّل لـ«مفيش صف» بدل «السكيما ناقصة». و٨ جداول الكود بيعملها
// جوه ensure() مكانتش في schema.sql أصلاً، فقاعدة بتتبني من schema.sql لوحدها
// كانت بتفتقدها والقراءة ترجع null في صمت.
//
// الإصلاح اللي التيست ده بيقيسه:
//   ١) schema.sql فيه الـ٨ جداول، والأعمدة مطابقة حرفيًا لـCREATE اللي في الموديول.
//   ٢) القارئ اللي بيبلع الخطأ بقى بيسجّل `[schema-fail]` على stderr (مش صامت)،
//      والقيمة المرجّعة زي ما هي (null) — مفيش تغيير سلوك للمستدعي.
//
//   node test/silent-catch-masks-schema.test.js

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '..');
if (!process.env.DATA_DIR) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-silentcatch-'));
  fs.writeFileSync(path.join(d, '.drill'), '');
  process.env.DATA_DIR = d;
}

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const TABLES = [
  ['agentpublish.js', 'agent_quote_requests'],
  ['agenttargets.js', 'agent_targets'],
  ['agenttargets.js', 'agent_referrals'],
  ['contractarchive.js', 'contract_archive'],
  ['ownerrefresh.js', 'owner_refresh'],
  ['payplan.js', 'dz_payplan_warn'],
  ['chat.js', 'trip_calls'],
  ['chat.js', 'trip_call_signals'],
];

const schemaText = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const db = new DatabaseSync(':memory:');
db.exec(schemaText);
const built = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));

function moduleDdl(file, table) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const i = src.indexOf('CREATE TABLE IF NOT EXISTS ' + table);
  if (i < 0) return null;
  const end = src.indexOf('`', i);
  if (end < 0) return null;
  let ddl = src.slice(i, end).trim();
  if (!/;\s*$/.test(ddl)) ddl += ';';
  return ddl;
}

// ١) الجداول موجودة في schema.sql وبتبني على قاعدة فاضية، والأعمدة مطابقة للموديول
for (const [file, table] of TABLES) {
  ok(new RegExp('CREATE TABLE IF NOT EXISTS ' + table + '\\b').test(schemaText), 'SILENT-CATCH-MASKS-SCHEMA: schema.sql فيه ' + table);
  ok(built.has(table), 'SILENT-CATCH-MASKS-SCHEMA: ' + table + ' بيتبني من schema.sql على قاعدة فاضية');
  const ddl = moduleDdl(file, table);
  ok(!!ddl, 'SILENT-CATCH-MASKS-SCHEMA: DDL ' + table + ' موجود في ' + file);
  if (ddl && built.has(table)) {
    const mem = new DatabaseSync(':memory:');
    mem.exec(ddl);
    const a = db.prepare('PRAGMA table_info(' + JSON.stringify(table) + ')').all().map((c) => c.name + ':' + c.type).sort();
    const b = mem.prepare('PRAGMA table_info(' + JSON.stringify(table) + ')').all().map((c) => c.name + ':' + c.type).sort();
    ok(JSON.stringify(a) === JSON.stringify(b), 'SILENT-CATCH-MASKS-SCHEMA: أعمدة ' + table + ' مطابقة بين schema.sql و' + file, { schema: a, module: b });
    mem.close();
  }
}

// ٢) الحارس نفسه: بيميّز خطأ السكيما ويسجّله، وبيسيب أي خطأ تاني في حاله
const SF = require('../schemafail');
const captured = [];
const realErr = console.error;
console.error = (...a) => { captured.push(a.join(' ')); };
try {
  ok(SF.isSchema(new Error('no such table: contract_archive')) === true, 'SILENT-CATCH-MASKS-SCHEMA: isSchema بيميّز «no such table»');
  ok(SF.isSchema(new Error('table x has no column named y')) === true, 'SILENT-CATCH-MASKS-SCHEMA: isSchema بيميّز «has no column named»');
  ok(SF.isSchema(new Error('SQLITE_BUSY: database is locked')) === false, 'SILENT-CATCH-MASKS-SCHEMA: isSchema مش بيلمّ خطأ مش سكيما');
  ok(SF.warn(new Error('no such table: t'), 'unit.test') === true, 'SILENT-CATCH-MASKS-SCHEMA: warn بيرجّع true لخطأ سكيما');
  ok(SF.warn(new Error('database is locked'), 'unit.test') === false, 'SILENT-CATCH-MASKS-SCHEMA: warn بيرجّع false لخطأ مش سكيما');
} finally {
  console.error = realErr;
}
ok(captured.filter((l) => l.indexOf('[schema-fail] unit.test') === 0).length === 1, 'SILENT-CATCH-MASKS-SCHEMA: warn بيسجّل سطر [schema-fail] واحد', captured);

// ٣) من الآخر: قارئ حقيقي على قاعدة الجدول فيها ناقص — بيرجّع نفس القيمة وبيبّين الخطأ
const D = require('../db');
const AT = require('../agenttargets');
AT.targetOf('AGT-1', '2026-12');
D.db.exec('DROP TABLE agent_targets');
const cap2 = [];
const realErr2 = console.error;
console.error = (...a) => { cap2.push(a.join(' ')); };
let val, threw = null;
try { val = AT.targetOf('AGT-1', '2026-12'); } catch (e) { threw = e; } finally { console.error = realErr2; }
ok(threw === null, 'SILENT-CATCH-MASKS-SCHEMA: القراءة مش بترمي (السلوك زي ما هو)', threw && threw.message);
ok(val === null, 'SILENT-CATCH-MASKS-SCHEMA: القيمة المرجّعة null زي الأول', val);
ok(cap2.some((l) => l.indexOf('[schema-fail] agenttargets.targetOf') === 0), 'SILENT-CATCH-MASKS-SCHEMA: الجدول الناقص بقى بيتسجل مش صامت', cap2);

// ٤) إقلاع كامل في بيئة نضيفة: كل جداول schema.sql بتتعمل، ومفيش «جدول ناقص» ولا كتابة مبلوعة
const cp = require('node:child_process');
const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-boot-'));
fs.writeFileSync(path.join(fresh, '.drill'), '');
let bootOut = '';
try {
  bootOut = cp.execFileSync(process.execPath, ['-e', "require('./db.js'); console.log('BOOT OK')"], {
    cwd: ROOT, env: Object.assign({}, process.env, { DATA_DIR: fresh }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000,
  });
} catch (e) { bootOut = String((e.stdout || '') + (e.stderr || '')); }
const missingAtBoot = (bootOut.match(/\[SCHEMA\] جدول ناقص: ?\S+/g) || []);
const swallowed = (bootOut.match(/\[procsafe\] swallowed_write: no such table: ?\S+/g) || []);
ok(/BOOT OK/.test(bootOut), 'SILENT-CATCH-MASKS-SCHEMA: db.js بيقلع على قاعدة نضيفة');
ok(missingAtBoot.length === 0, 'SILENT-CATCH-MASKS-SCHEMA: مفيش «جدول ناقص» عند الإقلاع', missingAtBoot.slice(0, 8));
ok(swallowed.length === 0, 'SILENT-CATCH-MASKS-SCHEMA: مفيش procsafe swallowed_write عند الإقلاع', swallowed.slice(0, 8));
const freshDb = new DatabaseSync(path.join(fresh, 'app.db'));
const freshTabs = new Set(freshDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
const schemaTabs = [...built].filter((t) => t.indexOf('sqlite_') !== 0);
const absent = schemaTabs.filter((t) => !freshTabs.has(t));
ok(absent.length === 0, 'SILENT-CATCH-MASKS-SCHEMA: كل جداول schema.sql موجودة بعد الإقلاع (' + schemaTabs.length + ')', absent.slice(0, 10));
for (const t of ['campaigns', 'content_items', 'debt_plans', 'deposit_receipts', 'client_truck_asks']) {
  if (!freshTabs.has(t)) { ok(false, 'SILENT-CATCH-MASKS-SCHEMA: ' + t + ' موجود بعد الإقلاع'); continue; }
  const cols = freshDb.prepare('PRAGMA table_info(' + JSON.stringify(t) + ')').all().map((c) => c.name);
  ok(cols.indexOf('is_test') >= 0, 'SILENT-CATCH-MASKS-SCHEMA: ' + t + '.is_test اتعمل عند الإقلاع (كان بيفشل بصمت)');
}
freshDb.close();
try { fs.rmSync(fresh, { recursive: true, force: true }); } catch (e) {}

db.close();
console.log('\nSILENT-CATCH-MASKS-SCHEMA: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
