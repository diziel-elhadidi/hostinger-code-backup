'use strict';
// ============================================================================
// GATES-PASSED-NOT-IN-SCHEMA — بند عالي (١ يناير ٢٠٢٧، أمر main)
//   العيب: gates_passed/gates_seq كانوا بيتضافوا بالـALTER من assignmentgates.ensure()
//   ومش مكتوبين في مصدر المخطط (schema-cols.json اللي schemaboot بيطبّقه عند الإقلاع).
//   فقاعدة جديدة أو مسترجعة بتفتقدهم، وأي كتابة عليهم بتتبلّع في صمت — بيانات بتضيع.
//   الإصلاح: العمودين في schema-cols.json + schemaguard بيرصد الناقص بدل ما يسكت.
//   node test/GATES-PASSED-NOT-IN-SCHEMA.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

const ROOT = path.resolve(__dirname, '..');
const SG = require('../schemaguard');

// ---- ١) الإعلان في مصدر المخطط ----
const cols = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema-cols.json'), 'utf8'));
const ops = (cols.tables && cols.tables.operations) || [];
const names = ops.map((c) => c.name);
for (const k of ['gates_passed', 'gates_seq']) {
  ok(names.indexOf(k) >= 0, 'GATES-PASSED-NOT-IN-SCHEMA: ' + k + ' معلن في schema-cols.json', names.indexOf(k) >= 0 ? undefined : 'مش موجود');
}
ok(SG.REQUIRED_COLUMNS && SG.REQUIRED_COLUMNS.operations && SG.REQUIRED_COLUMNS.operations.indexOf('gates_passed') >= 0 && SG.REQUIRED_COLUMNS.operations.indexOf('gates_seq') >= 0, 'GATES-PASSED-NOT-IN-SCHEMA: العمودين في قايمة الأعمدة الإلزامية في schemaguard');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/schemaguard'\)\.checkAtBoot/.test(srvSrc), 'GATES-PASSED-NOT-IN-SCHEMA: الفحص متوصل في الإقلاع (server.js → checkAtBoot)');
ok(/SCHEMA_GUARD_STRICT/.test(fs.readFileSync(path.join(ROOT, 'schemaguard.js'), 'utf8')), 'GATES-PASSED-NOT-IN-SCHEMA: الوضع الصارم موجود (ناقص = خطأ صريح)');

// ---- ٢) قاعدة جديدة من المخطط القانوني لازم تطلع بالعمودين ----
let sqlite = null;
try { sqlite = require('node:sqlite'); } catch (e) { sqlite = null; }
if (!sqlite || !sqlite.DatabaseSync) {
  ok(true, 'GATES-PASSED-NOT-IN-SCHEMA: (اتخطى sqlite — node:sqlite مش متاح)');
} else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-'));
  try {
    const db = new sqlite.DatabaseSync(path.join(dir, 'fresh.db'));
    require('../schemaboot').applyOn(db);
    const have = db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name);
    ok(have.length > 0, 'GATES-PASSED-NOT-IN-SCHEMA: جدول operations اتعمل من المخطط', have.length);
    ok(have.indexOf('gates_passed') >= 0, 'GATES-PASSED-NOT-IN-SCHEMA: قاعدة جديدة فيها gates_passed من غير أي ALTER وقت التشغيل');
    ok(have.indexOf('gates_seq') >= 0, 'GATES-PASSED-NOT-IN-SCHEMA: قاعدة جديدة فيها gates_seq');
    const v = SG.check(db, ROOT, true);
    ok(v.length === 0, 'GATES-PASSED-NOT-IN-SCHEMA: الفحص على قاعدة مبنية من المخطط = مفيش ناقص', JSON.stringify(v.slice(0, 3)));
    db.close();
  } catch (e) {
    bad++; console.log('✗ GATES-PASSED-NOT-IN-SCHEMA: قاعدة جديدة — ' + ((e && e.message) || e));
  }

  // ---- ٣) الضابط السالب: قاعدة فيها operations من غير العمود ⇒ الفحص بيمسكها ----
  try {
    const db2 = new sqlite.DatabaseSync(path.join(dir, 'neg.db'));
    db2.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT)');
    const v2 = SG.check(db2, ROOT, true);
    const gp = v2.filter((x) => /^operations\.gates_passed/.test(x));
    const gs = v2.filter((x) => /^operations\.gates_seq/.test(x));
    ok(gp.length === 1, 'GATES-PASSED-NOT-IN-SCHEMA: [ضابط سالب] gates_passed الناقص بيتبلّغ', JSON.stringify(v2.slice(0, 4)));
    ok(gs.length === 1, 'GATES-PASSED-NOT-IN-SCHEMA: [ضابط سالب] gates_seq الناقص بيتبلّغ');
    ok(gp.length && /GATES-PASSED-NOT-IN-SCHEMA/.test(gp[0]), 'GATES-PASSED-NOT-IN-SCHEMA: [ضابط سالب] البلاغ مسمّى بالبند', gp[0]);
    db2.close();
  } catch (e) {
    bad++; console.log('✗ GATES-PASSED-NOT-IN-SCHEMA: ضابط سالب — ' + ((e && e.message) || e));
  }

  // ---- ٤) جدول مش موجود أصلاً = مش شغل الفحص (مفيش إنذار كاذب) ----
  try {
    const db3 = new sqlite.DatabaseSync(path.join(dir, 'empty.db'));
    const v3 = SG.check(db3, ROOT, true).filter((x) => /^operations\.gates_/.test(x));
    ok(v3.length === 0, 'GATES-PASSED-NOT-IN-SCHEMA: قاعدة من غير جدول operations = مفيش إنذار كاذب', JSON.stringify(v3));
    db3.close();
  } catch (e) {
    bad++; console.log('✗ GATES-PASSED-NOT-IN-SCHEMA: قاعدة فاضية — ' + ((e && e.message) || e));
  }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
}

console.log('\n' + n + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
