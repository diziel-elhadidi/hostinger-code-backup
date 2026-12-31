'use strict';
// ============================================================================
// test/g4-GLAUDIT-SCHEMA-STRICT.test.js — GLAUDIT-SCHEMA-STRICT
// (أمر محمد ٢٨ ديسمبر ٢٠٢٦ عبر main: تريجرات تدقيق على gl_entries/gl_lines،
//  و SCHEMA_GUARD_STRICT صارم افتراضيًا.)
//
// القواعد المقيسة:
//  ١) التريجر **يسجّل مش يمنع**: إضافة/تعديل/حذف على الدفتر بتعدّي، وكل واحدة
//     بتتسجل في gl_audit_log بالوقت والصف قبل/بعد.
//  ٢) **الدفتر مبيتلمسش**: التريجر مابيغيّرش صف ولا بيزوّد صف — السجل بس.
//  ٣) الوضع الصارم للسكيما شغال: بعد الهجرة مفيش جدول/عمود ناقص (صفر)، وغياب
//     العمود = خطأ صريح مش تحذير.
// التشغيل: node test/g4-GLAUDIT-SCHEMA-STRICT.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-glaudit');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
// ٢٨ ديسمبر ٢٠٢٦ (أمر main): القاعدة كانت بتتبني من قالب /tmp القديم، فالفحص الصارم كان بيبلّغ عن
// أعمدة موجودة أصلًا في schema.sql. القالب بقى بيتولّد من schema.sql الحالي في كل ران — نفس
// اللي بوابة ops/test-gate.sh بتعمله — فالفحص بيقيس السكيما الحقيقية مش نسخة محفوظة.
{
  const tpl = path.join(DIR, 'schema-template.db');
  process.env.DZ_SCHEMA_TEMPLATE = tpl;
  try {
    require('node:child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'ops', 'schema-template.js'), path.join(__dirname, '..', 'schema.sql'), tpl], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { console.log('WARN: توليد قالب السكيما من schema.sql فشل — ' + (e && e.message)); }
}
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const SF = require('../schemafix');
const SG = require('../schemaguard');
let GA; try { GA = require('../glaudit'); } catch (e) { console.log('x GLAUDIT-SCHEMA-STRICT: glaudit مش موجود (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }

const logs = () => D.db.prepare('SELECT * FROM gl_audit_log ORDER BY id').all();

(async () => {
  console.log('== GLAUDIT-SCHEMA-STRICT: السكيما بتعدّي الوضع الصارم ==');
  SF.ensure(D.db);
  const missing = SG.check(D.db);
  ok('بعد الهجرة: صفر جدول/عمود ناقص (الوضع الصارم بيعدّي)', missing.length === 0, missing.slice(0, 8));
  let threw = null; try { SG.checkAtBoot(D.db); } catch (e) { threw = e.message; }
  ok('checkAtBoot مابيرميش على سكيما كاملة', threw === null, threw);
  const sgSrc = fs.readFileSync(path.join(__dirname, '..', 'schemaguard.js'), 'utf8');
  ok('الصارم افتراضي: مفيش شرط === \'1\' — الخروج بإعداد صريح 0 بس', !/SCHEMA_GUARD_STRICT === '1'/.test(sgSrc) && /_strictOff/.test(sgSrc));
  ok('غياب العمود = خطأ صريح (throw) مش تحذير', /throw new Error\('schemaguard: السكيما ناقصة/.test(sgSrc));

  console.log('== GLAUDIT-SCHEMA-STRICT: التريجرات موجودة على الجدولين ==');
  const trg = D.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'gl_audit_%'").all().map((r) => r.name);
  ok('٦ تريجرات (إضافة/تعديل/حذف × جدولين)', ['gl_entries', 'gl_lines'].every((t) => ['i', 'u', 'd'].every((o) => trg.includes('gl_audit_' + t + '_' + o))), trg);

  console.log('== GLAUDIT-SCHEMA-STRICT: تسجّل مش تمنع ==');
  const before = logs().length;
  const ins = D.db.prepare("INSERT INTO gl_entries(no,entry_date,memo,source,status,total,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)").run('JE-T1', D.now().slice(0, 10), 'قيد تجريبي', 'manual', 'draft', 100, 'acc1', D.now());
  const entryId = Number(ins.lastInsertRowid);
  ok('إضافة قيد على الدفتر عدّت (التريجر مامنعش)', !!D.db.prepare('SELECT id FROM gl_entries WHERE id=?').get(entryId));
  D.db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)').run(entryId, 1, '1100', 100, 0);
  D.db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)').run(entryId, 2, '4100', 0, 100);
  D.db.prepare("UPDATE gl_entries SET status='posted', posted_by='acc2', total=100 WHERE id=?").run(entryId);
  D.db.prepare("UPDATE gl_lines SET debit=100, note='تعديل' WHERE entry_id=? AND seq=1").run(entryId);
  D.db.prepare('DELETE FROM gl_lines WHERE entry_id=? AND seq=2').run(entryId);
  const after = logs();
  ok('كل كتابة اتسجلت (٦ عمليات: ٣ إضافة/تعديل/حذف على القيدين)', after.length - before === 6, { got: after.length - before, rows: after.slice(before).map((r) => r.tbl + ':' + r.op) });
  const insLog = after.find((r) => r.tbl === 'gl_entries' && r.op === 'insert');
  ok('سجل الإضافة فيه الصف بعد الكتابة', !!insLog && /JE-T1/.test(String(insLog.after_json || '')), insLog && String(insLog.after_json).slice(0, 120));
  const updLog = after.find((r) => r.tbl === 'gl_entries' && r.op === 'update');
  ok('سجل التعديل فيه قبل وبعد', !!updLog && /draft/.test(String(updLog.before_json || '')) && /posted/.test(String(updLog.after_json || '')), updLog && { b: String(updLog.before_json).slice(0, 80), a: String(updLog.after_json).slice(0, 80) });
  ok('مين عمل الكتابة متسجل من الصف (created_by/posted_by)', !!updLog && String(updLog.actor || '').length > 0, updLog && updLog.actor);
  const delLog = after.find((r) => r.tbl === 'gl_lines' && r.op === 'delete');
  ok('سجل الحذف فيه الصف اللي اتشال', !!delLog && /4100/.test(String(delLog.before_json || '')), delLog && String(delLog.before_json).slice(0, 120));
  ok('والوقت متسجل على كل سطر', after.slice(before).every((r) => !!r.at), after.slice(before).map((r) => r.at));

  console.log('== GLAUDIT-SCHEMA-STRICT: الدفتر مبيتلمسش بالتصحيح ==');
  const e = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(entryId);
  ok('القيد زي ما اتكتب (status=posted, total=100, مفيش صف زيادة)', e && e.status === 'posted' && Number(e.total) === 100, e && { status: e.status, total: e.total });
  ok('سطور القيد بعد الحذف = ١ بس', D.db.prepare('SELECT COUNT(*) c FROM gl_lines WHERE entry_id=?').get(entryId).c === 1);
  ok('مفيش قيد اتعدّل أو اتشال بواسطة التريجر (نفس الـid)', !!D.db.prepare('SELECT id FROM gl_entries WHERE id=?').get(entryId));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
