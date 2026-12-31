'use strict';
// ============================================================================
// test/refundrule-pod-movement-1231.test.js — REFUND-POD-MOVEMENT (٣١ ديسمبر ٢٠٢٦)
//
// العيب: `refundrule.movedOf` كان بيسأل جدول `pods` **مش موجود في السكيما**، والاستعلام جوه
//   `try/catch` فاضي ⇒ إشارة «فيه إثبات تسليم» عمرها ما اشتغلت. الإثبات متسجل في `attachments`
//   بنوع POD (نفس اللي compute.js:295 بيقراه).
// الأثر المقاس قبل الإصلاح: نقلة «مؤكدة» عليها POD حقيقي · مدفوع ١٠٬٠٠٠ · رسوم إلغاء ٣٬٠٠٠ «مستحقة»
//   ⇒ القاعدة كانت بتحكم **استرداد كامل ١٠٬٠٠٠** (mode=full، رسوم محتجزة صفر) بدل **٧٬٠٠٠**
//   (mode=balance، ٣٬٠٠٠ محتجزة) — ٣٬٠٠٠ زيادة تخرج للعميل في كل إلغاء وراه تسليم مسجّل.
//
//   node test/refundrule-pod-movement-1231.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-refundpod-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };

const D = require(path.join(ROOT, 'db'));
const RR = require(path.join(ROOT, 'refundrule'));
const K = require(path.join(ROOT, 'compute'));
const SRC = fs.readFileSync(path.join(ROOT, 'refundrule.js'), 'utf8');

const CODE = 'REFUND-POD-1';
try { D.db.prepare('DELETE FROM operations WHERE code=?').run(CODE); } catch (e) { }
D.db.prepare("INSERT INTO operations(code,status,start_date,cancel_fee,cancel_fee_state,is_test) VALUES(?,?,?,?,?,0)")
  .run(CODE, 'مؤكدة', '2026-12-30', 3000, 'مستحقة');
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES(?,?,?,?,?,?,?,?)")
  .run('operations', CODE, K.POD_KIND, 'pod.jpg', 'image/jpeg', 1234, 'x.jpg', '2026-12-30T10:00:00Z');

console.log('\n== ١) الإشارة بقت بتشتغل');
const row = D.getRow('operations', CODE);
const mv = RR.movedOf(row);
ok(mv.moved === true, 'نقلة عليها إثبات تسليم ⇒ «العربية اتحركت»', mv);
ok(mv.why === 'إثبات تسليم مسجل', 'والسبب مكتوب: إثبات تسليم مسجل', mv.why);

console.log('\n== ٢) أثر الفلوس');
const r = RR.ruleOf(Object.assign({}, row, { _paid: 10000 }));
ok(r.moved === true, 'القاعدة بقت شايفة الحركة', r.moved);
ok(r.mode === 'balance', 'الحكم balance (رسوم بتتخصم) مش full (استرداد كامل)', r.mode);
ok(r.fee_kept === 3000, 'الرسوم المحتجزة ٣٬٠٠٠ — كانت صفر قبل الإصلاح', r.fee_kept);
ok(r.refund === 7000, 'الاسترداد ٧٬٠٠٠ — كان ١٠٬٠٠٠ قبل الإصلاح', r.refund);

console.log('\n== ٣) القراءة من المصدر الصح');
ok(!/FROM pods\b/.test(SRC), 'مفيش أي استعلام على جدول `pods` المش موجود');
ok(/FROM attachments WHERE entity='operations' AND ref_code=\? AND kind=\?/.test(SRC), 'القراءة من attachments بنوع POD');
ok(/require\('\.\/compute'\)\.POD_KIND/.test(SRC), 'وبنفس الثابت اللي compute بيستخدمه (مصدر واحد للنوع)');

console.log('\n== ٤) نقلة من غير POD لسه مش متحركة');
const CODE2 = 'REFUND-NOPOD-1';
try { D.db.prepare('DELETE FROM operations WHERE code=?').run(CODE2); } catch (e) { }
D.db.prepare("INSERT INTO operations(code,status,start_date,cancel_fee,cancel_fee_state,is_test) VALUES(?,?,?,?,?,0)")
  .run(CODE2, 'مؤكدة', '2026-12-30', 3000, 'مستحقة');
const mv2 = RR.movedOf(D.getRow('operations', CODE2));
ok(mv2.moved === false, 'من غير إثبات تسليم ومفيش أي حركة ⇒ لسه استرداد كامل', mv2);
const r2 = RR.ruleOf(Object.assign({}, D.getRow('operations', CODE2), { _paid: 10000 }));
ok(r2.mode === 'full' && r2.refund === 10000, 'والاسترداد كامل ١٠٬٠٠٠ زي القاعدة', { mode: r2.mode, refund: r2.refund });

console.log('\nrefundrule-pod-movement: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
