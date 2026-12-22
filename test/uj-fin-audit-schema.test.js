'use strict';
// ============================================================================
// test/uj-fin-audit-schema.test.js — UJ-FIN-AUDIT-SCHEMA
//   fin-audit-schema.ensure(): لو جدول من جداول المال لسه مااتعملش، تريجراته بتتخطى (مش بتوقّع الباقي)،
//   وأول ما الجدول يتعمل بتتركّب في أول ensure تالي. أي فشل على جدول **موجود** بيفضل خطأ حقيقي.
//   الدليل: قبل الإصلاح ensure() كانت بترمي على أول جدول ناقص → fin_audit يفضل فاضي في صمت.
//   node test/uj-fin-audit-schema.test.js
// ============================================================================
const fs = require('fs'), os = require('os'), path = require('path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finaudit-uj-'));
let F;
try { F = require(process.env.FIN_AUDIT_JS || '../fin-audit-schema'); } catch (e) { console.log('✗ تحميل fin-audit-schema فشل: ' + e.message); process.exit(1); }

const db = new DatabaseSync(path.join(dir, 'a.db'));
db.exec('CREATE TABLE custody(id INTEGER PRIMARY KEY, code TEXT, amount REAL, side TEXT, review TEXT, received_by TEXT)');

// ١) جدول واحد موجود: التريجرات بتاعته بتتركّب والباقي بيتخطى من غير ما ترمي
let r1 = null, err1 = null;
try { r1 = F.ensure(db); } catch (e) { err1 = e; }
ok(!err1, '١) ensure() مابترميش لما فيه جداول لسه مااتعملتش', err1 && err1.message);
ok(r1 && r1.skipped === 44, '١) ٤٤ تريجر اتخطوا (جدولهم مش موجود)', r1 && String(r1.skipped));
ok(r1 && r1.created === 6, '١) اتعملوا ٦ جداد (الجدول + ٣ تريجرات العهدة + ٢ منع التعديل/المسح)', r1 && String(r1.created));
ok(db.prepare("SELECT 1 x FROM sqlite_master WHERE type='table' AND name='fin_audit'").get(), '١) جدول fin_audit اتعمل');
ok(db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='trigger' AND tbl_name='custody'").get().c === 3, '١) تريجرات العهدة التلاتة موجودة');
db.prepare("INSERT INTO custody(code,amount,side,review,received_by) VALUES('C-1',100,'client','ok','u1')").run();
db.prepare("DELETE FROM custody WHERE code='C-1'").run();
ok(db.prepare("SELECT count(*) c FROM fin_audit WHERE tbl='custody'").get().c >= 2, '١) التدقيق بيسجل الإضافة والمسح');

// ٢) أول ما الجدول يتعمل: تريجراته بتتركّب في ensure تالي
db.exec('CREATE TABLE expenses(id INTEGER PRIMARY KEY, code TEXT, amount REAL, payee TEXT, status TEXT, created_by TEXT, updated_by TEXT)');
const r2 = F.ensure(db);
ok(r2.skipped === 41 && r2.created === 3, '٢) تريجرات المصاريف اتركبت لما الجدول اتعمل', JSON.stringify({ created: r2.created, skipped: r2.skipped }));
ok(db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='trigger' AND tbl_name='expenses'").get().c === 3, '٢) ٣ تريجرات على expenses');
db.prepare("INSERT INTO expenses(code,amount,payee,status) VALUES('EX-1',50,'مورد','معتمد')").run();
ok(db.prepare("SELECT count(*) c FROM fin_audit WHERE tbl='expenses'").get().c === 1, '٢) المصروف الجديد اتسجل في fin_audit');

// ٣) مكرر: ensure تالت مابيكررش التريجرات
{ const before = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='trigger'").get().c;
  const r3 = F.ensure(db);
  const after = db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='trigger'").get().c;
  ok(before === after && r3.created === 0, '٣) ensure تاني مابيكررش حاجة', JSON.stringify({ before, after, created: r3.created })); }

// ٤) فشل حقيقي على جدول موجود بيفضل خطأ ظاهر (مش بيتخطى زي الجدول الناقص)
{ const db2 = new DatabaseSync(path.join(dir, 'b.db'));
  db2.exec('CREATE TABLE custody(id INTEGER PRIMARY KEY, code TEXT, amount REAL, side TEXT, review TEXT, received_by TEXT)');
  const broken = { prepare: (q) => db2.prepare(q), exec: (sql) => { if (/\sON\s+custody\b/.test(String(sql))) throw new Error('boom: مش قادر يعمل التريجر'); return db2.exec(sql); } };
  let e2 = null; try { F.ensure(broken); } catch (e) { e2 = e; }
  ok(!!e2 && /fin-audit-schema: فشل/.test(e2.message) && /boom/.test(e2.message), '٤) جدول موجود وتريجره وقع بيرمي خطأ صريح (مش بيتخطى)', e2 && e2.message.slice(0, 110)); }

// ٥) التعريف نفسه مااتغيّرش: الجدول + ٤٩ تريجر
ok(/CREATE TABLE IF NOT EXISTS fin_audit/.test(F.TABLE), '٥) تعريف الجدول زي ما هو');
ok(F.TRIGGERS.length === 49, '٥) ٤٩ تريجر زي ما هو', String(F.TRIGGERS.length));

fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
