'use strict';
// ============================================================================
// test/paysched-one-base.behavior.test.js
// PAYSCHED-ONE-BASE + ترحيل contract_pay_terms
//   العيب: جدول سداد النقلة (payplan.planFor) كان بيحسب الدفعات من agreed_price الخام،
//   بينما الأساس المعتمد في النظام كله (paysched.schedule عبر pricelayer: السعر + الخدمة + الإداري)
//   حاجة تانية ⇒ العميل يشوف جدول سداد أصغر من اللي عليه. والصف القياسي في contract_pay_terms
//   كان بيتكتب بـparty_code = NULL على سكيما فيها NOT NULL ⇒ الإدخال يفشل في صمت والشرط مايتسجلش.
//   القيمة اللي بتتقاس: مبالغ الدفعات ومجموعها (اللي شاشة السداد وبوابة العربون بيقروا منه)،
//   ووجود الصف القياسي في contract_pay_terms.
//   node test/paysched-one-base.behavior.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { passes++; console.log('✓ ' + l); } };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.01, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE operations(code TEXT PRIMARY KEY, offer TEXT, client TEXT, agreed_price REAL, client_price REAL, status TEXT, start_date TEXT, is_test INTEGER DEFAULT 0)`);
db.exec(`CREATE TABLE offers(code TEXT PRIMARY KEY, client TEXT, price REAL, tons REAL, unit TEXT, service_fee REAL, case_type TEXT)`);
// سكيما الإنتاج بالحرف: party_code TEXT NOT NULL
db.exec(`CREATE TABLE contract_pay_terms(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, code TEXT, name TEXT, deposit_pct REAL, after_load_pct REAL, before_unload_pct REAL, active INTEGER DEFAULT 1, notes TEXT, created_at TEXT, created_by TEXT, updated_at TEXT)`);
db.prepare("INSERT INTO offers(code,client,price,tons,unit,service_fee,case_type) VALUES('OF-1','CL-1',10000,20,'طن',500,'single')").run();
db.prepare("INSERT INTO operations(code,offer,client,agreed_price,client_price,status,start_date) VALUES('OP-1','OF-1','CL-1',10000,10000,'جاري التنفيذ','2026-12-27')").run();

stub('../db', { db, DATA_DIR: '/tmp', now: () => '2026-12-27T10:00:00Z', getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', isTestEnv: () => true, tx: (f) => f(), update: () => {}, hasTestCol: () => false, getRow: () => null });

const PS = require('../paysched');
const PP = require('../payplan');

const offer = db.prepare("SELECT * FROM offers WHERE code='OF-1'").get();
const S = PS.schedule(offer);                      // الأساس الواحد المعتمد
ok(!!S && S.total > 0, 'PAYSCHED-ONE-BASE: paysched.schedule بيرجّع أساس وإجمالي', JSON.stringify(S && S.total));
const rows = PP.planFor('OP-1');
const amt = (k) => { const r = rows.find((x) => x.key === k); return r ? +r.amount : null; };
const total = rows.reduce((a, r) => a + (+r.amount || 0), 0);

// ١) مجموع الدفعات = أساس paysched الواحد (مش agreed_price الخام)
same(total, S ? S.total : 0, 'PAYSCHED-ONE-BASE: مجموع دفعات الجدول = إجمالي paysched (الأساس الواحد)');
// ٢) كل دفعة = دفعة paysched المقابلة (بآخر دفعة بتمتص فرق التقريب)
const want = (k) => { const p = S.parts.find((x) => x.key === k); return p ? p.amount : 0; };
same(amt('deposit'), want('deposit'), 'PAYSCHED-ONE-BASE: العربون = عربون paysched');
same(amt('on_arrival'), want('after_load'), 'PAYSCHED-ONE-BASE: دفعة الوصول = دفعة paysched');
same(amt('before_unload'), want('before_unload'), 'PAYSCHED-ONE-BASE: دفعة قبل التفريغ = دفعة paysched');
// ٣) الترحيل: الصف القياسي في contract_pay_terms اتسجل فعلًا على سكيما party_code NOT NULL
const std = db.prepare("SELECT * FROM contract_pay_terms WHERE COALESCE(active,0)=1 AND COALESCE(party_code,'')=''").get();
ok(!!std, 'PAYSCHED-ONE-BASE: الصف القياسي في contract_pay_terms اتسجل (مش NOT NULL constraint failed)');
if (std) same(+std.deposit_pct + +std.after_load_pct + +std.before_unload_pct, 100, 'PAYSCHED-ONE-BASE: نسب الصف القياسي مجموعها ١٠٠');

console.log('\n' + (fails ? 'FAILED: ' + fails + ' فشل · ' + passes + ' نجح' : 'PASSED: ' + passes + ' فحص'));
process.exit(fails ? 1 : 0);
