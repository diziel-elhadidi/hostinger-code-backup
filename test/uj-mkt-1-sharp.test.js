'use strict';
// uj-mkt-1-sharp.test.js — UJ-MKT-1 «مصدر التسجيل على الطرف»: كود الحملة بصيغة CMP-XXXX بس، وما بيتسجلش على التسجيل
// إلا لو الحملة موجودة فعلًا، والتقرير بيعدّ تسجيلات الحملة والمعتمدين فيها.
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




const C = require(path.join(ROOT, 'campaignattr'));
C.ensure();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };

ok(C.codeOf('cmp-ab12') === 'CMP-AB12', 'كود الحملة بيتطبع لصيغة CMP-XXXXX', C.codeOf('cmp-ab12'));
ok(C.codeOf('جوجل') === '', 'نص حر مش كود حملة = مرفوض', C.codeOf('جوجل'));
ok(C.codeOf('CMP-') === '', 'كود فاضي = مرفوض', C.codeOf('CMP-'));
ok(C.codeOf('') === '', 'فاضي = مرفوض');

try { D.db.exec("CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, active INTEGER DEFAULT 1)"); } catch (e) { }
D.db.prepare("INSERT INTO campaigns (code, name, active) VALUES ('CMP-AB12', 'حملة أ', 1)").run();
ok(C.exists('CMP-AB12') === true, 'الحملة الموجودة بتتعرّف', C.exists('CMP-AB12'));
ok(C.exists('CMP-ZZZZ') === false, 'واللي مش موجودة لأ');

const u1 = Number(D.db.prepare("INSERT INTO users (username,name,role,active) VALUES ('mkt1','مصدر','client',1)").run().lastInsertRowid);
const u2 = Number(D.db.prepare("INSERT INTO users (username,name,role,active) VALUES ('mkt2','مصدر','client',1)").run().lastInsertRowid);
try { D.db.exec('ALTER TABLE signups ADD COLUMN campaign TEXT'); } catch (e) { }
D.db.prepare("INSERT INTO signups (user_id, status, kind, name) VALUES (?, 'معتمد', 'client', 'مصدر')").run(u1);
D.db.prepare("INSERT INTO signups (user_id, status, kind, name) VALUES (?, 'جديد', 'client', 'مصدر')").run(u2);
ok(C.set(u1, 'CMP-AB12') === 'CMP-AB12', 'المصدر بيتسجل على الطرف لما الحملة موجودة', C.set(u1, 'CMP-AB12'));
ok(D.db.prepare('SELECT campaign FROM signups WHERE user_id=?').get(u1).campaign === 'CMP-AB12', 'والقيمة محفوظة على صف التسجيل');
ok(C.set(u2, 'CMP-NOPE') === null, 'حملة مش موجودة = ما بتتسجلش', C.set(u2, 'CMP-NOPE'));
ok(D.db.prepare('SELECT campaign FROM signups WHERE user_id=?').get(u2).campaign == null, 'ومافيش قيمة كاذبة على التسجيل');

const st = C.stats('CMP-AB12');
ok(st.campaign === 'CMP-AB12' && st.signups === 1, 'التقرير بيعدّ تسجيل واحد للحملة', st);
ok(st.approved === 1, 'وبيعدّ المعتمدين فيها', st.approved);
ok(C.stats('').signups === 0, 'من غير كود = صفر مش خطأ');
done();
