'use strict';
// ============================================================================
// test/collect-manual-approval-0102.test.js
// قرار محمد ٢ يناير ٢٠٢٧ (عبر main): «تعتمد — أول ما يدفع يروح إشعارات للمبيعات والحسابات والأدمن».
//
// اللي التيست ده بيثبته (كل فحص بيمسك حاجة واحدة):
//   ١) تحصيل يدوي «بانتظار الاعتماد» **مش رصيد**: مش بيدخل حد الائتمان، والطلب الآجل بيترفض.
//   ٢) نفس التحصيل بعد الاعتماد **بقى رصيد**: بيدخل حد الائتمان (الرصيد الدائن) والطلب بيعدّي.
//   ٣) الاعتماد بيكتب قيد «تحصيل من عميل» في الدفتر بـreview='معتمد' — المصدر الوحيد للرصيد.
//   ٤) لحظة الاعتماد: إشعار واحد للمبيعات + الحسابات + الأدمن (٣ مستخدمين) — وصفر إشعار قبل الاعتماد.
//   ٥) الإيصال الملغى بيرجع الرصيد زي ما كان (الإشعار مش بديل عن القيد).
//
//   node test/collect-manual-approval-0102.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-collectapproval-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok COLLECT-MANUAL: ' + l); } else { fail++; console.log('x COLLECT-MANUAL: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const D = require(path.join(ROOT, 'db'));
const CG = require(path.join(ROOT, 'credit-gate'));
const PR = require(path.join(ROOT, 'paymentreceipts'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

// ---- بيانات الحفر: عميل شركة (الرصيد الدائن متاح لغير الأفراد) + تلات مستخدمين بالأدوار المطلوبة
const client = code(D.insert('parties', { name: 'عميل تحصيل يدوي', type: 'عميل باطن', status: 'نشط', credit_limit: 0 }, 'test'));
const mkUser = (username, role, name) => { const r = D.db.prepare('INSERT INTO users(username,name,role,active,review_account,created_at) VALUES(?,?,?,1,0,?)').run(username, name, role, D.now()); return Number(r.lastInsertRowid); };
const idSales = mkUser('sales_0102', 'sales', 'مبيعات');
const idAcc = mkUser('acc_0102', 'accountant', 'محاسب');
const idAcc2 = mkUser('acc2_0102', 'accountant', 'محاسب معتمد');
const idAdm = mkUser('adm_0102', 'admin', 'أدمن');
const ACC = { id: idAcc, username: 'acc_0102', role: 'accountant' };
const ACC2 = { id: idAcc2, username: 'acc2_0102', role: 'accountant' };   // اللي بيعتمد — الإشعار بيستثني صاحب الفعل
const OPS = { id: 9001, username: 'ops_0102', role: 'operations' };
const notesFor = (no) => D.db.prepare("SELECT user_id, title, ref_code FROM notifications WHERE ref_code=?").all(no);

// ---- ١) إيصال ٥٬٠٠٠ «بانتظار الاعتماد»
const rec = PR.create({ client_id: client, amount: 5000, method: 'cash', received_at: '2027-01-02' }, OPS);
const no = rec && rec.receipt_no;
ok('١) الإيصال اتعمل بحالة pending', !!no && rec.status === 'pending', rec && { no, status: rec.status });

// «بانتظار الاعتماد» مش رصيد: مفيش رصيد دائن، والطلب الآجل مرفوض على حد صفر
const pre = CG.prepaidOf(client);
ok('٢) قبل الاعتماد: الرصيد الدائن = ٠', pre === 0, { prepaid: pre });
const ev1 = CG.evaluate(client, 5000, { payTerms: 'آجل' });
ok('٣) قبل الاعتماد: طلب آجل ٥٬٠٠٠ مرفوض', ev1 && ev1.ok === false && ev1.code === 'CREDIT_LIMIT_ZERO', ev1 && { ok: ev1.ok, code: ev1.code, after: ev1.after, credit: ev1.credit });
ok('٤) قبل الاعتماد: مفيش أي إشعار اتبعت', notesFor(no).length === 0, { n: notesFor(no).length });

// ---- ٢) الاعتماد
const appr = PR.approve(no, {}, ACC2);
ok('٥) الإيصال اتاعتمد', appr && appr.status === 'approved', appr && { status: appr.status, ledger: appr.ledger_code });

// القيد في الدفتر: تحصيل من عميل · معتمد · بلا نقلة (رصيد دائن)
const lrow = (() => { try { return D.db.prepare('SELECT type, party, net, review, operation, void FROM ledger WHERE code=?').get(String(appr.ledger_code)); } catch (e) { return null; } })();
ok('٦) القيد في الدفتر: «تحصيل من عميل» بـreview=معتمد', !!lrow && lrow.type === 'تحصيل من عميل' && lrow.review === 'معتمد', lrow);
ok('٧) القيد بلا نقلة (رصيد دائن) ومش ملغى', !!lrow && !String(lrow.operation || '').trim() && String(lrow.void || '') !== 'نعم', lrow);

// بعد الاعتماد: بقى رصيد
const post = CG.prepaidOf(client);
ok('٨) بعد الاعتماد: الرصيد الدائن = ٥٬٠٠٠', post === 5000, { prepaid: post });
const ev2 = CG.evaluate(client, 5000, { payTerms: 'آجل' });
ok('٩) بعد الاعتماد: طلب آجل ٥٬٠٠٠ مغطّى بالرصيد', ev2 && ev2.ok === true && ev2.over === false, ev2 && { ok: ev2.ok, over: ev2.over, credit: ev2.credit });
const ev3 = CG.evaluate(client, 7000, { payTerms: 'آجل' });
ok('١٠) بعد الاعتماد: طلب ٧٬٠٠٠ أكبر من الرصيد ⇒ مرفوض', ev3 && ev3.ok === false && ev3.over === true, ev3 && { ok: ev3.ok, over: ev3.over, code: ev3.code });

// ---- ٣) الإشعارات: مبيعات + حسابات + أدمن
const nn = notesFor(no);
const ids = new Set(nn.map((r) => Number(r.user_id)));
ok('١١) لحظة الاعتماد: ٣ إشعارات بالظبط (من غير صاحب الفعل)', nn.length === 3 && !ids.has(idAcc2), { n: nn.length, ids: [...ids] });
ok('١٢) الإشعار وصل المبيعات', ids.has(idSales), { ids: [...ids], sales: idSales });
ok('١٣) الإشعار وصل المحاسب', ids.has(Number(ACC.id)), { ids: [...ids], acc: Number(ACC.id) });
ok('١٤) الإشعار وصل الأدمن', ids.has(idAdm), { ids: [...ids], admin: idAdm });
ok('١٥) الإشعار مربوط برقم الإيصال', nn.every((r) => String(r.ref_code) === String(no)), { refs: nn.map((r) => r.ref_code) });

// ---- ٤) الإلغاء: القيد بيتعلم void والرصيد يرجع
const vd = PR.voidReceipt(no, { reason: 'شيك مرتجع — تجربة' }, ACC2);
ok('١٦) الإيصال اتلغى', vd && vd.status === 'void', vd && { status: vd.status });
const lrow2 = (() => { try { return D.db.prepare('SELECT void FROM ledger WHERE code=?').get(String(appr.ledger_code)); } catch (e) { return null; } })();
ok('١٧) القيد اتعلّم ملغى', !!lrow2 && String(lrow2.void) === 'نعم', lrow2);
const afterVoid = CG.evaluate(client, 5000, { payTerms: 'آجل' });
ok('١٨) بعد الإلغاء: الطلب الآجل رجع مرفوض', afterVoid && afterVoid.ok === false, afterVoid && { ok: afterVoid.ok, code: afterVoid.code });

console.log('\n== COLLECT-MANUAL-APPROVAL-0102: ' + pass + ' نجح · ' + fail + ' فشل');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
