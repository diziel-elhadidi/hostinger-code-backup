'use strict';
// ============================================================================
// test/ka-credit-approve.test.js — اعتماد مراجعة السقف بيحفظ فعلًا
//   كان: UPDATE parties ... guarantee_kind, guarantee_amount, guarantee_exp, guarantee_ref
//   والأعمدة دي مش موجودة على parties (ولا ALTER بيضيفها) ⇒ no such column ⇒
//   الـUPDATE كله بيرمي ⇒ حد الائتمان وأيام الآجل مش بيتحفظوا خالص.
//   node test/ka-credit-approve.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-ka-credit-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'keyaccounts'));

const cols0 = D.db.prepare("PRAGMA table_info(parties)").all().map((c) => c.name);
const hasG = cols0.some((c) => c.startsWith('guarantee_'));
console.log('ℹ المخطط الجديد: parties فيها أعمدة الضمان = ' + hasG);

D.db.prepare("INSERT INTO parties(code,name,type,status,credit_limit,credit_days) VALUES(?,?,?,?,?,?)").run('KA-1', 'عميل اختبار', 'عميل', 'نشط', 100000, 15);
K.ensure();

let rv = null, err = null;
try { rv = K.createReview('KA-1', { new_limit: 500000, new_days: 30, note: 'رفع السقف بعد ضمان' }, 'admin'); } catch (e) { err = e.message; }
ok(!!rv && rv.id > 0, 'طلب المراجعة اتسجل', err || JSON.stringify(rv));

let res = null; err = null;
try { res = K.decideReview(rv.id, true, 'موافق', 'admin'); } catch (e) { err = e.message; }
ok(!err, 'اعتماد المراجعة مابيرميش', err);
ok(res && res.status === 'معتمد', 'حالة المراجعة بقت معتمد', res && res.status);

const p = D.db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get('KA-1');
ok(Number(p.credit_limit) === 500000, 'حد الائتمان اتحفظ على الطرف (500000)', p.credit_limit);
ok(Number(p.credit_days) === 30, 'أيام الآجل اتحفظت على الطرف (30)', p.credit_days);

const row = D.db.prepare('SELECT guarantee_kind, guarantee_amount FROM ka_credit_reviews WHERE id=?').get(rv.id);
ok(row && row.guarantee_kind != null, 'بيانات الضمان محفوظة في مراجعة الائتمان نفسها', row && row.guarantee_kind);

// ---------- الحالة اللي على برود: parties من غير أعمدة الضمان ----------
for (const c of ['guarantee_kind', 'guarantee_amount', 'guarantee_exp', 'guarantee_ref']) {
  try { D.db.exec('ALTER TABLE parties DROP COLUMN ' + c); } catch (e) {}
}
const cols1 = D.db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
ok(!cols1.some((c) => c.startsWith('guarantee_')), 'تهيئة: parties بقت من غير أعمدة الضمان (زي القاعدة بعد استرجاع بلا الأعمدة)');

D.db.prepare('INSERT INTO parties(code,name,type,status,credit_limit,credit_days) VALUES(?,?,?,?,?,?)').run('KA-2', 'عميل برود', 'عميل', 'نشط', 200000, 10);
let rv2 = null; err = null;
try { rv2 = K.createReview('KA-2', { new_limit: 750000, new_days: 45, note: 'رفع سقف على قاعدة قديمة' }, 'admin'); } catch (e) { err = e.message; }
ok(!!rv2 && rv2.id > 0, 'طلب المراجعة على قاعدة من غير أعمدة الضمان اتسجل', err);
let res2 = null; err = null;
try { res2 = K.decideReview(rv2.id, true, 'موافق', 'admin'); } catch (e) { err = e.message; }
ok(!err, 'الاعتماد على قاعدة من غير أعمدة الضمان مابيرميش', err);
const p2 = D.db.prepare('SELECT credit_limit, credit_days FROM parties WHERE code=?').get('KA-2');
ok(Number(p2.credit_limit) === 750000 && Number(p2.credit_days) === 45, 'السقف (750000) وأيام الآجل (45) اتحفظوا فعلًا', JSON.stringify(p2));

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
