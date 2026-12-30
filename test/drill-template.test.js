'use strict';
// test/drill-template.test.js — DRILL-TEMPLATE
// ops/schema-template.js كان بيعدّ «CREATE TABLE» اللي جوه تعليق كجدول، فـschema.sql الحقيقي
// بيطلع TPL_NAMES=599 وTPL_TABLES=598 ⇒ rc=3 ⇒ ops/test-gate.sh بيرفض كل ران.
// التيست ده بيثبت: التعليق مش بيتعدّ · الجدول الحقيقي بيتعدّ · والعدّ الحقيقي على schema.sql مطابق.
//   node test/drill-template.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const ROOT = path.join(__dirname, '..');
const TOOL = path.join(ROOT, 'ops', 'schema-template.js');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-drill-template-'));

function run(sqlText, tag) {
  const src = path.join(DIR, tag + '.sql');
  const out = path.join(DIR, tag + '.db');
  fs.writeFileSync(src, sqlText);
  try {
    const stdout = execFileSync(process.execPath, [TOOL, src, out], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const m = stdout.match(/TPL_NAMES=(\d+)\s+TPL_TABLES=(\d+)/);
    return { rc: 0, names: m ? Number(m[1]) : -1, tables: m ? Number(m[2]) : -1, stdout };
  } catch (e) {
    const stdout = String(e.stdout || '');
    const m = stdout.match(/TPL_NAMES=(\d+)\s+TPL_TABLES=(\d+)/);
    return { rc: e.status == null ? -1 : e.status, names: m ? Number(m[1]) : -1, tables: m ? Number(m[2]) : -1, stdout };
  }
}

// ١) تعليق شبه جدول + جدول حقيقي واحد ⇒ العدّ ١ مش ٢
const commentOnly = [
  '-- CREATE TABLE IF NOT EXISTS ghost (id INTEGER);',
  '-- على أي CREATE TABLE قديم فوق.',
  '/* CREATE TABLE "blocked_ghost" (id INTEGER); */',
  'CREATE TABLE IF NOT EXISTS real_one (id INTEGER PRIMARY KEY, name TEXT);',
  ''
].join('\n');
let r = run(commentOnly, 'comment');
ok(r.rc === 0, 'تعليق شبه جدول مابيكسرش العدّ (rc=0)', r);
ok(r.names === 1 && r.tables === 1, 'التعليق مش بيتعدّ: جدول حقيقي واحد = ١ و١', r);

// ٢) جدول حقيقي زيادة ⇒ العدّ يزيد واحد
const twoReal = commentOnly + 'CREATE TABLE IF NOT EXISTS real_two (id INTEGER PRIMARY KEY);\n';
const r2 = run(twoReal, 'two');
ok(r2.rc === 0, 'جدولين حقيقيين = rc=0', r2);
ok(r2.names === r.names + 1 && r2.tables === r.tables + 1, 'الجدول الحقيقي بيزوّد العدّ واحد', { before: r.names, after: r2.names });

// ٣) سطر تعليق فيه «IF NOT EXISTS» مش بيتحسب اسمه «if»
const ifTrap = '-- جدول بيعمله الكود بـCREATE TABLE IF NOT EXISTS جوه ensure()\nCREATE TABLE t_if (id INTEGER);\n';
const r3 = run(ifTrap, 'iftrap');
ok(r3.rc === 0 && r3.names === 1, '«IF NOT EXISTS» جوه تعليق مابيتحسبش جدول اسمه if', r3);

// ٤) نص محفوظ فيه «--» مش بيتشالش كتعليق
const keepDash = "CREATE TABLE t_dash (id INTEGER, note TEXT DEFAULT 'a -- b');\n";
const r4 = run(keepDash, 'dash');
ok(r4.rc === 0 && r4.names === 1 && r4.tables === 1, 'النص المحفوظ اللي فيه -- مابيتلمسش', r4);

// ٥) العدّ الحقيقي على schema.sql مطابق (ده اللي كان بيوقف كل ران)
const realSql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const r5 = run(realSql, 'real');
ok(r5.rc === 0, 'schema.sql الحقيقي = rc=0 (كان ٣)', r5);
ok(r5.names === r5.tables, 'عدد الأسماء = عدد الجداول في schema.sql', { names: r5.names, tables: r5.tables });
ok(r5.tables > 500, 'العدّ لسه بيشوف الجداول الحقيقية (أكتر من ٥٠٠)', r5.tables);

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\nDRILL-TEMPLATE: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
