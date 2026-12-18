'use strict';
// ============================================================================
// test/p387-restore-drill.test.js — بند ٣٨٧: اختبار استرجاع شهري على بيئة منفصلة
//   node test/p387-restore-drill.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), '.p387-'));   // 2026-12-19 (أمر main): tmpdir مش الـhome — الأطلال كانت بتتكوم
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }
fs.mkdirSync(path.join(DIR, 'backups'), { recursive: true });
fs.writeFileSync(path.join(DIR, 'backups', 'Diziel-backup-auto-2026-12-10-0330.dzbk'), 'y'.repeat(2048));   // الأقدم الأول
fs.writeFileSync(path.join(DIR, 'backups', 'Diziel-backup-auto-2026-12-17-0330.dzbk'), 'x'.repeat(2048));   // الأحدث آخر (mtime)
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
let spawnResult = { status: 0, stdout: JSON.stringify({ ok: true, tables: 42, operations: 1337 }), stderr: '' };
const fakeRunner = () => spawnResult;
stub('../db', {
  DATA_DIR: DIR, db, now: () => '2026-12-01T01:00:00.000Z', getSettings: () => ({}), setSetting: () => {}, getRow: () => null,
  bump: () => {}, noTest: () => '', prepare: (q) => db.prepare(q),
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
});
let RD;
try { RD = require('../restoredrill'); }
catch (e) { console.log('✗ تحميل restoredrill فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) أحدث نسخة ----------
ok(String(RD.latestBackup()).endsWith('2026-12-17-0330.dzbk'), 'بيختار أحدث نسخة احتياطية', String(RD.latestBackup()));

// ---------- ٢) مش أول الشهر: مفيش شغل ----------
const r0 = RD.maybeRun({ day: '2026-12-15' });
ok(r0.skipped === true && /أول الشهر/.test(r0.why), 'يوم ١٥: مفيش استرجاع (مش أول الشهر)');
ok(RD.lastDrill() === null, 'مفيش صف اتسجل');

// ---------- ٣) أول الشهر: بيشتغل ويسجل نجاح ----------
const r1 = RD.maybeRun({ day: '2026-12-01', runner: fakeRunner });
ok(!r1.skipped && r1.ok === true, 'يوم ١: الاسترجاع اتعمل ونجح');
const d1 = RD.lastDrill();
ok(d1 && d1.ok === 1 && d1.month === '2026-12' && d1.tables === 42 && d1.operations === 1337, 'النتيجة اتسجلت في الجدول (جداول ٤٢ · نقلات ١٣٣٧)', JSON.stringify(d1));

// ---------- ٤) نفس الشهر تاني: مفيش تكرار ----------
const r2 = RD.maybeRun({ day: '2026-12-01', runner: fakeRunner });
ok(r2.skipped === true && /الشهر ده اتعمل/.test(r2.why), 'نفس الشهر: مش بيتكرر');

// ---------- ٥) فشل الاسترجاع بيتسجل فشل ----------
spawnResult = { status: 1, stdout: JSON.stringify({ error: 'hash mismatch' }), stderr: 'fail' };
const r3 = RD.maybeRun({ day: '2027-01-01', runner: fakeRunner });
ok(r3.ok === false, 'لو الاسترجاع فشل: النتيجة فشل مش نجاح');
const d3 = RD.lastDrill();
ok(d3 && d3.ok === 0 && /hash mismatch/.test(String(d3.detail)), 'سبب الفشل متسجل');

// ---------- ٦) الشهر اللي فشل بيفضل مستحق ----------
ok(RD.doneThisMonth('2027-01-05') === false, 'شهر فشل: لسه مستحق (مفيش نجاح مسجل)');

// ---------- ٧) الحالة ----------
const st = RD.status();
ok(st.last && st.last.month === '2027-01', 'الحالة بتعرض آخر استرجاع');
ok(typeof st.env === 'string' && st.env.length > 0, 'بيئة الاسترجاع المنفصلة معروفة', st.env);

// ---------- ٨) التدقيق ----------
const aud = db.prepare("SELECT action FROM audit WHERE action LIKE 'restore_drill%'").all().map(x => x.action);
ok(aud.includes('restore_drill_ok') && aud.includes('restore_drill_fail'), 'النجاح والفشل الاتنين بيتسجلوا في التدقيق', JSON.stringify(aud));

// ---------- ٩) النداء من الليلية ----------
const nightly = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
ok(/restoredrill'\)\.maybeRun/.test(nightly), 'الليلية بتنادي maybeRun');
ok(/rddDay/.test(nightly), 'فيه حارس عشان مايتنفذش كل دقيقة');

try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
