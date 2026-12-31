'use strict';
// ============================================================================
// P40 · OPERATIONS-TRUCK-TYPE-NO-COLUMN
// «نوع الشاحنة» على النقلة: الفورم كان بيعرّفه ومفيش عمود في operations ⇒ الحقل
// بيتبعت ويتوه، و٩ نقلات من ١٣١ (بلا عربية) مالهاش نوع خالص.
// الفحص: العمود موجود بعد الإقلاع · الهجرة بتضيفه على قاعدة قديمة · الفورم فيه الحقل ·
// القيمة بتتخزن وبتتقرا (والنقلة اللي بلا عربية كمان).
//   node test/OPERATIONS-TRUCK-TYPE-NO-COLUMN.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('optrucktype');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const M = require(path.join(ROOT, 'meta.js'));
const cols = () => D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);

// ١) العمود موجود على قاعدة مبنية من schema.sql + الهجرة
ok(cols().includes('truck_type'), '١) operations.truck_type موجود بعد الإقلاع', cols().filter((c) => /truck/.test(c)).join(','));

// ٢) الفورم بيعرّض الحقل (select من قايمة أنواع الشاحنات)
const fld = (M.entities.operations.fields || []).find((f) => f.k === 'truck_type');
ok(!!fld && fld.t === 'select' && fld.opts === 'truck_types', '٢) فورم العمليات فيه «نوع الشاحنة» (select · truck_types)', JSON.stringify(fld && { t: fld.t, o: fld.opts }));

// ٣-٦) التخزين والقراءة (زرع مباشر — نفس نمط بقية التيستات في الريبو)
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-OTT','عميل نوع','عميل مباشر')").run();
D.db.prepare("INSERT INTO operations(code,start_date,status,truck_type,cargo,tons,created_at) VALUES('OP-OTT-1','2026-12-28','في الطريق','مبردة','حديد',18,'2026-12-28T08:00:00Z')").run();
const row1 = D.db.prepare("SELECT truck_type FROM operations WHERE code='OP-OTT-1'").get();
ok(!!(row1 && row1.truck_type === 'مبردة'), '٣) النوع بيتخزن على النقلة', row1 && row1.truck_type);

D.db.prepare("UPDATE operations SET truck_type='جامبو' WHERE code='OP-OTT-1'").run();
const row2 = D.db.prepare("SELECT truck_type FROM operations WHERE code='OP-OTT-1'").get();
ok(!!(row2 && row2.truck_type === 'جامبو'), '٤) التعديل بيمشي على العمود', row2 && row2.truck_type);

// نقلة بلا عربية (زي الـ٩ من ١٣١) بتحمل نوع
D.db.prepare("INSERT INTO operations(code,start_date,status,truck,truck_type,cargo,tons,created_at) VALUES('OP-OTT-2','2026-12-28','في الطريق',NULL,'ستائر','حديد',12,'2026-12-28T08:00:00Z')").run();
const row3 = D.db.prepare("SELECT truck, truck_type FROM operations WHERE code='OP-OTT-2'").get();
ok(!!(row3 && !row3.truck && row3.truck_type === 'ستائر'), '٥) نقلة بلا عربية بيبقى لها نوع مخزّن', JSON.stringify(row3));

const K = require(path.join(ROOT, 'compute.js'));
let seen = null;
try { const c = K.computeAll(); const o = (c.R.operations || []).find((x) => x.code === 'OP-OTT-2'); seen = o ? o.truck_type : null; } catch (e) { seen = 'ERR ' + e.message; }
ok(seen === 'ستائر', '٦) computeAll بترجّع truck_type للنقلة', String(seen));

// ٧-٨) الهجرة على قاعدة «قديمة»: قاعدة اتبنت قبل العمود — بنشيل العمود (زي قاعدة برود) ونعيد الإقلاع
const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-optrucktype-old-'));   // اسم بيئة معروف لـenvguard
let mig = 'ERR';
try {
  const step = (code) => spawnSync(process.execPath, ['-e', code], { env: { ...process.env, DATA_DIR: oldDir, NODE_ENV: 'test', BOOTFP_STORE: path.join(oldDir, 'bootfp.json') }, encoding: 'utf8' });
  const a = step(`
    const D=require(${JSON.stringify(path.join(ROOT, 'db.js'))});
    D.db.exec('ALTER TABLE operations DROP COLUMN truck_type');
    D.db.prepare("INSERT INTO operations(code,start_date,status,cargo,tons,created_at) VALUES('OP-OLD','2026-12-20','في الطريق','حديد',10,'2026-12-20T08:00:00Z')").run();
    const c=D.db.prepare('PRAGMA table_info(operations)').all().map(x=>x.name);
    console.log(JSON.stringify({dropped:!c.includes('truck_type')}));
  `);
  if (a.status !== 0) throw new Error('prep: ' + String(a.stderr).slice(-300));
  const b = step(`
    const D=require(${JSON.stringify(path.join(ROOT, 'db.js'))});
    const c=D.db.prepare('PRAGMA table_info(operations)').all().map(x=>x.name);
    const r=D.db.prepare("SELECT code,truck_type FROM operations WHERE code='OP-OLD'").get();
    console.log(JSON.stringify({has:c.includes('truck_type'),kept:!!r,tt:r&&r.truck_type}));
  `);
  if (b.status !== 0) throw new Error('boot: ' + String(b.stderr).slice(-300));
  const lastJson = (out) => { const lines = String(out).trim().split('\n').filter((l) => l.trim().startsWith('{')); return JSON.parse(lines[lines.length - 1]); };
  const j = lastJson(b.stdout);
  mig = JSON.stringify(j);
  ok(j.has === true, '٧) الهجرة زوّدت العمود على قاعدة قديمة (العمود كان مشيل)', mig);
  ok(j.kept === true && j.tt == null, '٨) والصف القديم فضل زي ما هو (النوع فاضي مش مكسور)', mig);
} catch (e) { fail += 2; console.log('✗ ٧-٨) فحص الهجرة: ' + e.message); }
finally { try { fs.rmSync(oldDir, { recursive: true, force: true }); } catch (e) { } }

console.log('RESULT OPERATIONS-TRUCK-TYPE-NO-COLUMN pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
