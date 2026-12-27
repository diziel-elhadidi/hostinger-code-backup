'use strict';
// UJ-RF-3 — مكافأة الإحالة على الناحيتين: المُحيل والمُحال على نفس النقلة.
// العيب: sweep كان بيسجّل مكافأة المُحيل بس — المُحال مفيش له صف خالص.
// الإصلاح: c9524341 · الأب: 554b965f.
// التيست بيستخدم sweep (موجود في النسختين) ويعدّ الصفوف الناتجة — رقم، مش وجود دالة.
//   node test/uj-rf-3-two-sides.behavior.test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-rf3-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

const D = require('../db');
const RF = require('../referral');

D.setSetting('reward_referral_value', 500);
D.setSetting('reward_referee_value', 200);
D.setSetting('rewards_enabled', true);
const now = D.now();
const mk = (un, party, referrer) => D.db.prepare('INSERT INTO users(username,salt,hash,role,party,referrer_user,active,created_at) VALUES(?,?,?,?,?,?,1,?)').run(un, 's', 'h', 'client', party, referrer || null, now).lastInsertRowid;
const refId = mk('rf3-ref', null, null);
const kidId = mk('rf3-kid', 'CD-RF3', refId);
// نقلة مقفولة مالياً على قاعدة حقيقية (عشان closedOps يلاقيها في النسختين)
// العميل بييجي من العرض المرتبط بالنقلة (operations مالوش عمود client)
try { D.db.prepare("INSERT INTO offers(code,client,status,date,from_place,to_place,price,currency) VALUES('OF-RF3','CD-RF3','تم التسليم','2026-12-18','أ','ب',20000,'جنيه')").run(); } catch (e) { console.log('WARN offer: ' + e.message); }
try { D.db.prepare("INSERT INTO operations(code,offer,status,delivery_date,start_date,created_at) VALUES('OP-RF3','OF-RF3','مقفلة مالياً','2026-12-19','2026-12-18',?)").run(now); } catch (e) { console.log('WARN ops: ' + e.message); }
try { D.db.prepare("INSERT INTO ledger(code,date,type,party,operation,net,currency,review,void) VALUES('TX-RF3',?,'تحصيل من عميل','CD-RF3','OP-RF3',20000,'جنيه','معتمد','لا')").run(now.slice(0, 10)); } catch (e) { console.log('WARN ledger: ' + e.message); }

const out = RF.sweep();
const rows = D.db.prepare("SELECT id, referrer_user, referred_user, amount FROM rewards WHERE trip='OP-RF3'").all();
ok(out && out.added === 2, 'UJ-RF-3: النقلة الواحدة بتسجّل مكافأتين (المُحيل والمُحال)', { out, rows });
ok(rows.length === 2, 'UJ-RF-3: صفين مكافأة على نفس النقلة', rows.length);
const amounts = rows.map((r) => +r.amount).sort((a, b) => a - b);
ok(amounts.includes(500) && amounts.includes(200), 'UJ-RF-3: قيمة المُحيل ٥٠٠ وقيمة المُحال ٢٠٠ (ناحيتين بقيمتين)', amounts);

const again = RF.sweep();
ok(again && again.added === 0, 'UJ-RF-3: sweep تاني مش بيكرر', again && again.added);

console.log('\n' + (fail ? '✗' : '✓') + ' UJ-RF-3: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
