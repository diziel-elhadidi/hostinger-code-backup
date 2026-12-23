'use strict';
// ============================================================================
// بنود كبار العملاء — UJ-KA-3 (أولوية الإسناد) · UJ-KA-8 (بوابة تقارير خاصة) · UJ-KA-10 (تقرير كبار العملاء)
//   node test/uj-ka-key-accounts.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-ka-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const KA = require(path.join(ROOT, 'keyaccounts'));
const now = D.now();

D.db.prepare('INSERT INTO parties(code,name,type,tier,status,created_at) VALUES(?,?,?,?,?,?)').run('K-1', 'عميل كبير', 'عميل', 'كبار', 'نشط', now);
D.db.prepare('INSERT INTO parties(code,name,type,tier,status,created_at) VALUES(?,?,?,?,?,?)').run('S-1', 'عميل عادي', 'عميل', null, 'نشط', now);
D.db.prepare('INSERT INTO parties(code,name,type,tier,status,created_at) VALUES(?,?,?,?,?,?)').run('X-1', 'تصنيف تاني', 'عميل', 'مميز', 'نشط', now);

// ---------- UJ-KA-3 ----------
let k = KA.isKey('K-1');
ok(k.key === false, 'UJ-KA-3 · من غير تصنيفات مضبوطة في الإعدادات مفيش عميل كبير (مفيش تصنيف مخترع في الكود)', JSON.stringify(k));
D.setSetting('key_accounts', { tiers: ['كبار'] });
k = KA.isKey('K-1');
ok(k.key === true && k.tier === 'كبار', 'UJ-KA-3 · العميل المصنّف «كبار» بقى عميل كبير', JSON.stringify(k));
ok(KA.isKey('S-1').key === false, 'UJ-KA-3 · العميل بدون تصنيف مش عميل كبير');
ok(KA.isKey('X-1').key === false, 'UJ-KA-3 · تصنيف مش في القايمة مش عميل كبير');
ok(KA.priorityOf('K-1').rank < KA.priorityOf('S-1').rank, 'UJ-KA-3 · ترتيب الإسناد بيقدّم العميل الكبير', KA.priorityOf('K-1').rankk('K-1') + ' < ' + KA.priorityRank('S-1'));
const q = [{ code: 'OP-1', client: 'S-1' }, { code: 'OP-2', client: 'K-1' }, { code: 'OP-3', client: 'S-1' }];
const sorted = KA.orderForAssignment(q, (r) => r.client);
ok(sorted[0].code === 'OP-2', 'UJ-KA-3 · طابور الإسناد بيبدأ بنقلة العميل الكبير', sorted.map((x) => x.code).join(','));
ok(sorted.filter((x) => x.client === 'S-1').map((x) => x.code).join(',') === 'OP-1,OP-3', 'UJ-KA-3 · ترتيب باقي النقلات ما اتغيّرش');
const agentsSrc = fs.readFileSync(path.join(ROOT, 'opsagents.js'), 'utf8');
ok(/orderForAssignment/.test(agentsSrc) && /key_account/.test(agentsSrc), 'UJ-KA-3 · وكيل الإسناد بيستخدم الأولوية وبيعلّم الاقتراح');

// ---------- UJ-KA-8 ----------
const uKey = { id: 1, username: 'k1', role: 'portal', party: 'K-1' };
const uNormal = { id: 2, username: 's1', role: 'portal', party: 'S-1' };
let r = KA.myReport(uKey);
ok(r && r.ok === true && r.client && r.client.client === 'K-1', 'UJ-KA-8 · العميل الكبير بيفتح تقريره', r && r.client && r.client.client);
ok(r && Array.isArray(r.trips), 'UJ-KA-8 · التقرير فيه نقلاته');
let blocked = null;
try { KA.myReport(uNormal); } catch (e) { blocked = e; }
ok(blocked && blocked.status === 403, 'UJ-KA-8 · العميل غير الكبير مقفول عليه برسالة واضحة', blocked && blocked.message);
let noParty = null;
try { KA.myReport({ id: 3, username: 'x', role: 'portal', party: '' }); } catch (e) { noParty = e; }
ok(noParty && noParty.status === 403, 'UJ-KA-8 · حساب مش مربوط بعميل مقفول');
ok(r.note && /حسابك/.test(r.note), 'UJ-KA-8 · البوابة بتوضح إن التقرير لحسابه بس');

// ---------- UJ-KA-10 ----------
const rep = KA.report();
ok(rep && Array.isArray(rep.rows), 'UJ-KA-10 · تقرير كبار العملاء بيرجع صفوف');
ok(rep.rows.length === 1 && rep.rows[0].client === 'K-1', 'UJ-KA-10 · التقرير فيه كبار العملاء بس', JSON.stringify(rep.rows.map((x) => x.client)));
ok(rep.rows[0] && ['trips', 'revenue', 'on_time', 'late', 'avg_price', 'last_trip'].every((f) => f in rep.rows[0]), 'UJ-KA-10 · التقرير فيه النقلات والإيراد والالتزام بالمواعيد ومتوسط السعر');
ok(rep.totals && rep.totals.clients === 1, 'UJ-KA-10 · إجماليات التقرير محسوبة', JSON.stringify(rep.totals));
ok(typeof rep.rule === 'string' && rep.rule.length > 10, 'UJ-KA-10 · قاعدة التصنيف مكتوبة في التقرير');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
