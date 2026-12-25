'use strict';
// ============================================================================
// UJ-QUOTE-WITHDRAW-NOTIFY — السحب بيسجل إنه بلّغ العميل
//   القديم: withdraw() بيبعت إشعار العميل فعلًا، بس client_notified_at مكانش بيتكتب
//   (بيتكتب من إجراء «notified» اليدوي بس) — فعدّاد الشاشة يفضل مفتوح للأبد.
//   (أ) عميل ليه حساب بوابة -> client_notified_at مليان + صف إشعار بالـtag
//   (ب) عميل بلا حساب بوابة -> sent=0 -> client_notified_at فاضي + تدقيق
//   (ج) على e39a42eb الحالتين (أ) و(ب) بيفشلوا (المكالمة نفسها بتنجح بس الحقل فاضي).
//   node test/uj-quote-withdraw-notify.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-qwn-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const db = D.db;
const Q = require(path.join(ROOT, 'quotes'));
const K = require(path.join(ROOT, 'compute'));
const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((x) => x.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return null; return db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const future = new Date(Date.now() + 15 * 60000).toISOString();

ins('parties', { code: 'CL-W1', name: 'عميل سحب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000011' });
ins('parties', { code: 'SP-W1', name: 'مورد سحب', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000012' });
ins('offers', { code: 'OF-W1', client: 'CL-W1', market: 'نعم', status: 'مفتوح', approval: 'معتمد', currency: 'EGP', tons: 20, from_place: 'القاهرة', to_place: 'أسيوط', date: D.todayISO ? D.todayISO() : new Date().toISOString().slice(0, 10) });
ins('supplier_quotes', { code: 'SQ-W1', offer: 'OF-W1', supplier: 'SP-W1', status: Q.ST ? Q.ST.accepted : 'مقبول', price: 5000, client_price: 5500, trucks: 1, accepted_via: 'العميل', accepted_at: D.now(), cancel_until: future });
const h = D.hashPw('pw');
db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('clw1', 'عميل سحب', 'portal', 'CL-W1', h.salt, h.hash);
// 2026-12-25 (PERMS-5-FAILCLOSED = قرار أمني صح): الإشعار للعميل بيمشي على صلاحية «عروض»،
// وهي منح صريح (partyroles.js:52 EXPLICIT_GRANT) — مش افتراضي من المصفوفة. الفيكستشر كان
// بيزرع مستخدم بوابة بلا perms، فبقى صفر مستلمين بعد القرار. بنزرع المنح صريح هنا.
db.prepare("UPDATE users SET perms=? WHERE username='clw1'").run(JSON.stringify({ offers: true }));

const c = K.computeAll();
const qrow = () => db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-W1'").get();
const u = { username: 'admin', role: 'admin', name: 'مدير' };

// (أ) عميل ليه حساب بوابة
let err = null; try { Q.withdraw(qrow(), c, u, 'مش قادر أنفذ النقلة', bad); } catch (e) { err = e; }
ok(!err, '(أ) السحب نجح', err && err.message);
const a1 = qrow();
ok(a1.status === 'منسحب' || a1.status !== 'مقبول', '(أ) حالة العرض بقت منسحبة', a1.status);
ok(!!a1.client_notified_at, '(أ) client_notified_at اتكتب', a1.client_notified_at);
ok(String(a1.client_notified_by || '') !== '', '(أ) client_notified_by اتكتب', a1.client_notified_by);
const nrow = db.prepare("SELECT * FROM notifications WHERE tag='offer-OF-W1-declined'").all();
ok(nrow.length >= 1, '(أ) صف إشعار للعميل بالـtag', nrow.length);

// (ب) عميل بلا حساب بوابة
db.prepare("DELETE FROM users WHERE username='clw1'").run();
ins('parties', { code: 'CL-W2', name: 'عميل بلا حساب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000013' });
ins('offers', { code: 'OF-W2', client: 'CL-W2', market: 'نعم', status: 'مفتوح', approval: 'معتمد', currency: 'EGP', tons: 20, from_place: 'القاهرة', to_place: 'أسيوط' });
ins('supplier_quotes', { code: 'SQ-W2', offer: 'OF-W2', supplier: 'SP-W1', status: Q.ST ? Q.ST.accepted : 'مقبول', price: 5000, client_price: 5500, trucks: 1, accepted_via: 'العميل', accepted_at: D.now(), cancel_until: future });
const c2 = K.computeAll();
let err2 = null; try { Q.withdraw(db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-W2'").get(), c2, u, 'مش قادر أنفذ النقلة', bad); } catch (e) { err2 = e; }
ok(!err2, '(ب) السحب نجح برضه (الإشعار مش شرط)', err2 && err2.message);
const b1 = db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-W2'").get();
ok(!b1.client_notified_at, '(ب) client_notified_at فاضي لما مفيش مستلم', b1.client_notified_at);
const aud = db.prepare("SELECT * FROM audit WHERE action='quote_withdraw_client_unnotified'").all();
ok(aud.length >= 1, '(ب) سطر تدقيق quote_withdraw_client_unnotified', aud.length);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
