'use strict';
// uj-signup-nid-sharp.test.js — UJ-SIGNUP-NID: عمود signups.national_id موجود في الترحيل (وإلا كل تسجيل جديد ٥٠٠)،
// وقايمة مستندات التسجيل بتتفكّ لعنوان + اختياري قبل ما تتكتب (المصفوفة كانت بترمي cannot be bound).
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




const OB = require(path.join(ROOT, 'onboard'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const cols = D.db.prepare('PRAGMA table_info(signups)').all().map((c) => c.name);
ok(cols.includes('national_id'), 'عمود signups.national_id موجود بعد الإقلاع', cols.filter((c) => /nid|national/.test(c)));
const u = Number(D.db.prepare("INSERT INTO users (username,name,role,active) VALUES ('nid1','رقم قومي','client',1)").run().lastInsertRowid);
let ins = null;
try { ins = D.db.prepare("INSERT INTO signups (user_id,kind,name,status,national_id) VALUES (?,?,?,?,?)").run(u, 'client', 'رقم قومي', 'جديد', '29001011234567'); } catch (e) { ins = e; }
ok(ins && ins.lastInsertRowid, 'التسجيل بالرقم القومي بيتكتب من غير ٥٠٠', ins && String(ins.message || ''));
const back = D.db.prepare('SELECT national_id FROM signups WHERE user_id=?').get(u);
ok(back && back.national_id === '29001011234567', 'والرقم بيتقرا زي ما اتكتب', back && back.national_id);
let badShape = [];
for (const kind of Object.keys(OB.DEFAULT_DOCS)) for (const ent of OB.DEFAULT_DOCS[kind]) {
  if (Array.isArray(ent)) { if (ent.length !== 2 || typeof ent[0] !== 'string') badShape.push(kind + ':' + JSON.stringify(ent)); }
  else if (typeof ent !== 'string') badShape.push(kind + ':' + typeof ent);
}
ok(badShape.length === 0, 'كل عنصر في مستندات التسجيل نص أو [نص، اختياري]', badShape.slice(0, 3));
const sid = Number(ins.lastInsertRowid);
const stmt = D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at,optional) VALUES(?,?,?,?,?,?)');
let bound = 0, bindErr = null;
for (const kind of Object.keys(OB.DEFAULT_DOCS)) for (const ent of OB.DEFAULT_DOCS[kind]) {
  const [t, op] = Array.isArray(ent) ? ent : [ent, 0];
  try { stmt.run(sid, t, 'مطلوب', 'النظام', D.now(), op ? 1 : 0); bound++; } catch (e) { bindErr = String(e.message || e); }
}
ok(bindErr === null, 'وكلها بتتكتب في مستندات التسجيل من غير خطأ ربط', bindErr);
ok(bound > 0 && D.db.prepare('SELECT COUNT(*) n FROM signup_docs WHERE signup_id=?').get(sid).n === bound, 'وعدد الصفوف المكتوبة = عدد المستندات', bound);
done();
