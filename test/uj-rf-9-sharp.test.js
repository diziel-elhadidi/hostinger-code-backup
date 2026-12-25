'use strict';
// uj-rf-9-sharp.test.js — UJ-RF-9 «تقرير إحالات لكل قناة»: الإحالات بتتجمّع بالقناة (signups.src_channel/utm/heard_from)
// وطريقة وصول الكود، والمجاميع بتطابق عدد الحسابات المُحالة.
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




const R = require(path.join(ROOT, 'referral'));
R.ensure();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const ref = Number(D.db.prepare("INSERT INTO users (username,name,role,active) VALUES ('rf9-ref','محيل','client',1)").run().lastInsertRowid);
const a = Number(D.db.prepare("INSERT INTO users (username,name,role,active,ref_code,referrer_user) VALUES ('rf9-a','أ','client',1,'X1',?)").run(ref).lastInsertRowid);
const b = Number(D.db.prepare("INSERT INTO users (username,name,role,active,ref_code,referrer_user) VALUES ('rf9-b','ب','client',1,'X2',?)").run(ref).lastInsertRowid);
try { D.db.exec('ALTER TABLE signups ADD COLUMN src_channel TEXT'); } catch (e) { }
D.db.prepare("INSERT INTO signups (user_id, status, kind, name, src_channel) VALUES (?, 'معتمد', 'client', 'أ', 'google')").run(a);
D.db.prepare("INSERT INTO signups (user_id, status, kind, name, src_channel) VALUES (?, 'جديد', 'client', 'ب', 'facebook')").run(b);
const rep = R.byChannel();
ok(rep && Array.isArray(rep.rows), 'التقرير بيرجّع صفوف بالقناة', rep && typeof rep.rows);
ok(rep.totals.accounts === 2, 'المجموع = ٢ حساب مُحال', rep.totals.accounts);
ok(rep.rows.length >= 2, 'وفيه صف لكل قناة', rep.rows.length);
const g = rep.rows.find((x) => String(x.channel).toLowerCase().includes('google'));
ok(g && g.accounts === 1, 'قناة google فيها حساب واحد', g && g.channel);
ok(rep.rows.every((x) => typeof x.reward_value === 'number' && typeof x.trips === 'number' && typeof x.blocked === 'number'), 'كل صف فيه الرحلات والمكافآت والمحجوب');
const sorted = rep.rows.map((x) => x.accounts);
ok(sorted.join(',') === sorted.slice().sort((p, q) => q - p).join(','), 'الصفوف مرتبة تنازلي بعدد الحسابات', sorted);
ok(typeof rep.note === 'string' && /قناة|القناة/.test(rep.note), 'وفيه ملاحظة بتشرح مصدر القناة', rep.note);
done();
