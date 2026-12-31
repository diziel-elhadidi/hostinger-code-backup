'use strict';
// ============================================================================
// DEF-039 · FM-12 — إقرار التأمين على الطلب بيتسجل فعلاً
//
// العيب (تاب «ملاحظات» — DEF-039): reqsteps.persistOnOffer بيكتب ٤ أعمدة على offers
//   (ins_declared_by · ins_policy_no · ins_no_insurance_ack · ins_declared_at) وهما
//   موجودين في schema.sql بس — مش معرّفين في meta.js (مصدر الترحيل) ولا في
//   schema-cols.json (مصدر إصلاح القواعد القديمة عند الإقلاع). فالقاعدة اللي بتتبني
//   بالإقلاع مابتعملهمش ⇒ «no such column: ins_declared_by» ⇒ إقرار العميل بالتأمين
//   (مؤمَّن/بدون تأمين + المسؤولية) بيضيع والطلب بيرجع ٤٠٠ PERSIST_FAILED.
//
// التيست بينادي الكود الحقيقي مش نسخة منه:
//   ١) قاعدة مبنية بالإقلاع الحقيقي (db.js) — الأعمدة موجودة.
//   ٢) reqsteps.persistOnOffer — قراءة القيم بعد الكتابة (round-trip).
//   ٣) schemaboot.applyOn على قاعدة «قديمة» مفيهاش الأعمدة — بيضيفهم من schema-cols.json.
//
// التشغيل: node test/def-039-ins-declaration.test.cjs
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-def039-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try {
  const ep = require.resolve(path.join(__dirname, '..', 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try { const pp = require.resolve(path.join(__dirname, '..', 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const RS = require('../reqsteps');

const COLS = ['ins_declared_by', 'ins_policy_no', 'ins_no_insurance_ack', 'ins_declared_at'];
const colsOf = (db) => new Set(db.prepare('PRAGMA table_info("offers")').all().map((r) => r.name));

console.log('== ١) قاعدة مبنية بالإقلاع الحقيقي: الأعمدة موجودة ==');
{
  const have = colsOf(D.db);
  for (const c of COLS) ok('offers.' + c + ' موجود', have.has(c), [...have].filter((x) => /^ins_/.test(x)));
}

console.log('== ٢) الإقرار بيتسجل على الطلب (round-trip من الكود الحقيقي) ==');
const t = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-DEF039', 'عميل إقرار التأمين', 'عميل مباشر', 'نشط', 'فرد', t);
D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,ins_type,created_at) VALUES(?,?,?,?,?,?,?,?)').run('OF-DEF039', t.slice(0, 10), 'PT-DEF039', 'القاهرة', 'أسيوط', 'جديد', 'uninsured', t);
D.bump();

const r1 = RS.persistOnOffer('OF-DEF039', { by: 'none', ack: true });
ok('«بدون تأمين» بإقرار ⇒ اتسجل (كان PERSIST_FAILED)', r1 && r1.ok === true, r1);
const row1 = D.db.prepare('SELECT ins_declared_by, ins_no_insurance_ack, ins_declared_at FROM offers WHERE code=?').get('OF-DEF039');
ok('ins_declared_by = none على الصف', row1 && row1.ins_declared_by === 'none', row1);
ok('ins_no_insurance_ack = 1 (إقرار المسؤولية)', row1 && Number(row1.ins_no_insurance_ack) === 1, row1);
ok('ins_declared_at متسجل بوقت', row1 && !!row1.ins_declared_at, row1);

const r2 = RS.persistOnOffer('OF-DEF039', { by: 'carrier', policy_no: 'POL-2026-777', ack: false });
ok('مؤمَّن من الناقل برقم وثيقة ⇒ اتسجل', r2 && r2.ok === true && r2.policy_no === 'POL-2026-777', r2);
const row2 = D.db.prepare('SELECT ins_declared_by, ins_policy_no, ins_no_insurance_ack FROM offers WHERE code=?').get('OF-DEF039');
ok('رقم الوثيقة اتكتب على الطلب', row2 && row2.ins_policy_no === 'POL-2026-777' && row2.ins_declared_by === 'carrier', row2);
ok('إقرار «بدون تأمين» اتشال لما بقى مؤمَّن', row2 && Number(row2.ins_no_insurance_ack) === 0, row2);

const r3 = RS.persistOnOffer('OF-DEF039', { by: 'client' });
ok('إفصاح ناقص (عميل من غير رقم وثيقة) مرفوض مش متسجل', r3 && r3.ok === false, r3);

console.log('== ٣) قاعدة قديمة (بدون الأعمدة): الإقلاع بيضيفهم من schema-cols.json ==');
{
  const { DatabaseSync } = require('node:sqlite');
  const legacyPath = path.join(DIR, 'legacy.db');
  const legacy = new DatabaseSync(legacyPath);
  legacy.exec('CREATE TABLE "offers" (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, ins_type TEXT, cargo_value REAL)');
  const before = new Set(legacy.prepare('PRAGMA table_info("offers")').all().map((r) => r.name));
  ok('قبل الإصلاح: الأعمدة مش موجودة (نفس حالة برود القديمة)', COLS.every((c) => !before.has(c)), [...before]);
  const SB = require('../schemaboot');
  const out = SB.applyOn(legacy, { schema: false, createMissingTables: false });
  const after = new Set(legacy.prepare('PRAGMA table_info("offers")').all().map((r) => r.name));
  ok('بعد الإقلاع: الأربعة اتضافوا', COLS.every((c) => after.has(c)), { cols_added: out && out.colsAdded, failed: out && out.failed });
  ok('مفيش فشل في الإقلاع', !(out && out.failed && out.failed.length), out && out.failed);
  legacy.close();
}

console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
