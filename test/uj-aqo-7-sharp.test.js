'use strict';
// uj-aqo-7-sharp.test.js — UJ-AQO-7 «صور العربية»
// خمس زوايا إلزامية (أمامي · خلفي · يمين · شمال · لوحة). الناقص بيتحسب، وزاوية واحدة لكل وحدة — الأحدث بتحل محل القديمة.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const T = require(path.join(ROOT, 'truckphotos'));
D.db.exec('CREATE TABLE IF NOT EXISTS trucks(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, head_plate TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)');
D.db.prepare("INSERT INTO trucks(code,head_plate) VALUES('TR-1','ن ق ل 4521')").run();
const mkAtt = (nm) => {
  const cols = D.db.prepare('PRAGMA table_info(attachments)').all().filter((c) => c.notnull && !c.dflt_value && !c.pk);
  const names = cols.map((c) => c.name), vals = cols.map((c) => (c.name === 'entity' ? 'trucks' : c.name === 'ref_code' ? 'TR-1' : c.name === 'name' ? nm : (c.type || '').toUpperCase().indexOf('INT') >= 0 ? 0 : ''));
  return Number(D.db.prepare('INSERT INTO attachments(' + names.join(',') + ') VALUES(' + names.map(() => '?').join(',') + ')').run(...vals).lastInsertRowid);
};
const att = mkAtt('p.jpg');
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };

ok(T.REQUIRED.length === 5 && ['front', 'rear', 'right', 'left', 'plate'].every((k) => T.REQUIRED.includes(k)), 'خمس زوايا إلزامية معرّفة', T.REQUIRED);

let noTruck = null;
try { T.add({ truck: 'TR-X', angle: 'front', by: 'ops1', bad, nf }); } catch (e) { noTruck = e; }
ok(noTruck && noTruck.status === 404, 'عربية مش موجودة = ٤٠٤', noTruck && noTruck.message);
let badAngle = null;
try { T.add({ truck: 'TR-1', angle: 'top', by: 'ops1', bad, nf }); } catch (e) { badAngle = e; }
ok(badAngle && badAngle.status === 400, 'زاوية غير معروفة مرفوضة', badAngle && badAngle.message);

const g0 = T.gaps('TR-1');
ok(g0.missing_keys.length === 5 && g0.percent === 0 && g0.complete === false, 'عربية من غير صور: ٥ ناقصة و٠٪', { m: g0.missing_keys, p: g0.percent });
ok(g0.plate === 'ن ق ل 4521', 'الكارت بيجيب لوحة العربية من ملفها', g0.plate);

for (const a of ['front', 'rear', 'right']) T.add({ truck: 'TR-1', angle: a, attachment_id: att, by: 'ops1', bad, nf });
const g3 = T.gaps('TR-1');
ok(g3.percent === 60 && g3.missing_keys.join(',') === 'left,plate', 'بعد ٣ صور: ٦٠٪ والناقص شمال ولوحة', { p: g3.percent, m: g3.missing_keys });
ok(g3.have.length === 3 && g3.missing.length === 2, 'والقايمة بتفصل اللي موجود عن الناقص', { have: g3.have, missing: g3.missing });

for (const a of ['left', 'plate']) T.add({ truck: 'TR-1', angle: a, attachment_id: att, by: 'ops1', bad, nf });
const g5 = T.gaps('TR-1');
ok(g5.complete === true && g5.percent === 100 && g5.missing_keys.length === 0, 'بعد الخمسة: مكتملة ١٠٠٪', g5.percent);

const att2 = mkAtt('p2.jpg');
T.add({ truck: 'TR-1', angle: 'front', attachment_id: att2, by: 'ops1', bad, nf });
const list = T.list('TR-1').filter((r) => r.angle === 'front');
ok(list.length === 1 && list[0].attachment_id === att2, 'زاوية واحدة لكل وحدة: الصورة الأحدث حلت محل القديمة', list.map((r) => r.attachment_id));
ok(T.list('TR-1').length === 5, 'ومجموع الصور ٥ مش ٦', T.list('TR-1').length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
