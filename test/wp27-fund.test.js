'use strict';
// test/wp27-fund.test.js — WP-27 تكملة: خزنة توزيع وسحب أرباح الشركاء.
//   node test/wp27-fund.test.js
// قاعدة فاضية في .testdata/wp27fund — مفيش أي لمس لقاعدة test ولا prod.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.WP27F_DIR || path.join(__dirname, '..', '.testdata', 'wp27fund');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const P = require('../partners');

let fails = 0; let passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { passes++; console.log('✓ ' + l); } };
const same = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, 'متوقع ' + w + ' · طلع ' + g);
const badThrow = (fn, frag, l) => { try { fn(); ok(false, l, 'ما رفضش'); } catch (e) { ok(String(e.message).includes(frag), l, 'رسالة غير متوقعة: ' + e.message); } };

const realStatements = require('../statements');
// partners.js بيحتفظ بنفس كائن الموديول، فالتبديل بيحصل على الدالة نفسها
const realIncome = realStatements.incomeStatement;
const stub = (net) => { realStatements.incomeStatement = () => ({ cur: 'EGP', total_revenue: 500000, total_expenses: 500000 - net, net_profit: net, deferred_revenue: 0 }); };
stub(100000);

const p1 = D.insert('partners', { name: 'محمد الحديدي', kind: 'شريك حصص', share_pct: 0.6, join_date: '2024-01-01', status: 'نشط', agreement_no: 'AGR-1' }, 'test');
const p2 = D.insert('partners', { name: 'أحمد صابر', kind: 'شريك حصص', share_pct: 0.4, join_date: '2024-01-01', status: 'نشط', agreement_no: 'AGR-2' }, 'test');

// ---------- اعتماد التوزيع — أول خطوة قبل الخزنة ----------
badThrow(() => P.approvePeriod('2026-10', 'EGP', 'admin'), 'مفيش سطور توزيع', 'اعتماد فترة من غير توزيع محسوب بيترفض');

// ---------- توزيع بضغطة: من قائمة الدخل للخزنة ----------
console.log('\n— توزيع بضغطة —');
const c1 = P.commit('2026-11', 'EGP', 'admin');
eq(c1.saved.length, 2, 'التوزيع البضغطة كتب سطر لكل شريك');
let f = P.fund('EGP');
eq(f.totals.earned, 0, 'قبل الاعتماد مفيش مستحق في الخزنة (السطور «محسوب» بس)');
stub(150000);
badThrow(() => P.approvePeriod('2026-11', 'EGP', 'admin'), 'صافي الربح اتغيّر', 'الاعتماد بيترفض لو صافي الربح اتغيّر بعد حساب التوزيع');
stub(100000);
const apv = P.approvePeriod('2026-11', 'EGP', 'admin');
same(apv.approved, 2, 'اعتماد التوزيع اعتمد سطرين');
eq(apv.amount, 100000, 'إجمالي التوزيع المعتمد ١٠٠٬٠٠٠');
ok(D.db.prepare("SELECT 1 x FROM audit WHERE action='partner_distribute_approve'").get(), 'الاعتماد في سجل التدقيق');
badThrow(() => P.approvePeriod('2026-11', 'EGP', 'admin'), 'مفيش سطور توزيع', 'ما ينفعش يتعتمد مرتين');
f = P.fund('EGP');
eq(f.totals.earned, 100000, 'بعد الاعتماد الخزنة فيها ١٠٠٬٠٠٠ مستحق');
eq(f.totals.available, 100000, 'المتاح = المستحق قبل أي سحب');
const r1 = f.partners.find((x) => x.code === p1);
eq(r1.earned, 60000, 'نصيب الشريك ٦٠٪ = ٦٠٬٠٠٠');
eq(r1.available, 60000, 'المتاح للشريك ٦٠٬٠٠٠');
const r2 = f.partners.find((x) => x.code === p2);
eq(r2.earned, 40000, 'نصيب الشريك التاني ٤٠٬٠٠٠');

// ---------- طلب سحب ----------
console.log('\n— طلب السحب —');
badThrow(() => P.requestWithdrawal({ partner: p1, amount: 70000, cur: 'EGP' }, 'fin'), 'أكبر من المتاح', 'سحب أكبر من المتاح بيترفض');
badThrow(() => P.requestWithdrawal({ partner: p1, amount: 0, cur: 'EGP' }, 'fin'), 'اكتب مبلغ', 'سحب بمبلغ صفر بيترفض');
badThrow(() => P.requestWithdrawal({ partner: 'PT-999', amount: 100, cur: 'EGP' }, 'fin'), 'الشريك غير موجود', 'سحب لشريك مش موجود بيترفض');
const w1 = P.requestWithdrawal({ partner: p1, amount: 20000, cur: 'EGP', method: 'تحويل بنكي', period: '2026-11', note: 'دفعة أولى' }, 'fin');
same(w1.status, 'بانتظار الاعتماد', 'طلب السحب بيتسجل «بانتظار الاعتماد»');
f = P.fund('EGP');
const r1b = f.partners.find((x) => x.code === p1);
eq(r1b.inflight, 20000, 'المبلغ المطلوب بقى «معلّق»');
eq(r1b.available, 40000, 'المتاح نقص لـ٤٠٬٠٠٠ بعد الطلب');
eq(r1b.earned, 60000, 'المستحق ما اتغيّرش بالطلب');

// ---------- الاعتماد والصرف ----------
console.log('\n— الاعتماد والصرف —');
badThrow(() => P.payWithdrawal(w1.code, { method: 'تحويل بنكي', ref_no: 'TRX-1', receipt_doc: 'DOC-1' }, 'fin'), 'لازم يكون «معتمد»', 'الصرف قبل الاعتماد بيترفض');
P.approveWithdrawal(w1.code, 'admin');
const wr = D.db.prepare('SELECT * FROM partner_withdrawals WHERE code=?').get(w1.code);
same(wr.status, 'معتمد', 'السحب بقى «معتمد»');
same(wr.approved_by, 'admin', 'اعتماد السحب مسجل باسم اللي اعتمد');
ok(D.db.prepare("SELECT 1 x FROM audit WHERE action='partner_withdraw_approve' AND code=?").get(w1.code), 'الاعتماد في سجل التدقيق');
badThrow(() => P.payWithdrawal(w1.code, { method: 'تحويل بنكي', ref_no: '', receipt_doc: 'DOC-1' }, 'fin'), 'مرجع التحويل', 'صرف بتحويل من غير مرجع بيترفض');
badThrow(() => P.payWithdrawal(w1.code, { method: 'تحويل بنكي', ref_no: 'TRX-1', receipt_doc: '' }, 'fin'), 'إيصال', 'صرف من غير إيصال بيترفض');
const pay = P.payWithdrawal(w1.code, { method: 'تحويل بنكي', ref_no: 'TRX-1', receipt_doc: 'DOC-0012' }, 'fin');
same(pay.status, 'مصروف', 'السحب بقى «مصروف» بعد تسجيل المرجع والإيصال');
f = P.fund('EGP');
const r1c = f.partners.find((x) => x.code === p1);
eq(r1c.paid, 20000, 'المسحوب ٢٠٬٠٠٠');
eq(r1c.inflight, 0, 'مفيش معلّق بعد الصرف');
eq(r1c.available, 40000, 'المتاح ٤٠٬٠٠٠');
eq(f.totals.paid, 20000, 'إجمالي المسحوب من الخزنة ٢٠٬٠٠٠');
eq(f.totals.available, 80000, 'المتاح في الخزنة ٨٠٬٠٠٠ (١٠٠٬٠٠٠ − ٢٠٬٠٠٠)');

// ---------- منع تجاوز الرصيد وإلغاء السحب ----------
console.log('\n— الحماية والإلغاء —');
badThrow(() => P.requestWithdrawal({ partner: p1, amount: 45000, cur: 'EGP' }, 'fin'), 'أكبر من المتاح', 'طلب أكبر من الباقي (٤٠٬٠٠٠) بيترفض');
const w2 = P.requestWithdrawal({ partner: p2, amount: 10000, cur: 'EGP' }, 'fin');
badThrow(() => P.cancelWithdrawal(w1.code, {}, 'admin'), 'اتصرف', 'إلغاء سحب مصروف بيترفض');
const cx = P.cancelWithdrawal(w2.code, { reason: 'الشريك طلب تأجيل' }, 'admin');
same(cx.status, 'ملغى', 'إلغاء السحب المعلّق بيعدي');
f = P.fund('EGP');
const r2b = f.partners.find((x) => x.code === p2);
eq(r2b.inflight, 0, 'السحب الملغي رجّع المبلغ للرصيد');
eq(r2b.available, 40000, 'المتاح رجع ٤٠٬٠٠٠ بعد الإلغاء');

// ---------- سجل الحركة ----------
console.log('\n— سجل الحركة —');
const mv = P.movements(p1, 'EGP');
ok(mv.rows.length >= 2, 'السجل فيه التوزيع والسحب');
const last = mv.rows[mv.rows.length - 1];
eq(last.balance, 40000, 'الرصيد الجاري آخر السجل = المتاح (٤٠٬٠٠٠)');
ok(mv.rows.some((x) => x.kind === 'توزيع أرباح' && x.in === 60000), 'سطر التوزيع داخل ب٦٠٬٠٠٠');
ok(mv.rows.some((x) => x.kind === 'سحب' && x.out === 20000), 'سطر السحب خارج ب٢٠٬٠٠٠');
ok(mv.rows.every((x, i) => i === 0 || x.date >= mv.rows[i - 1].date), 'السجل مرتب بالتاريخ');

// ---------- عملة تانية ما تختلطش ----------
console.log('\n— العملات —');
const fUsd = P.fund('USD');
eq(fUsd.totals.earned, 0, 'خزنة الدولار فاضية — كل عملة لوحدها');
eq(P.balanceOf(p1, 'USD').available, 0, 'رصيد الشريك بالدولار صفر');

// ---------- مسار السيرفر ----------
console.log('\n— الشجرة والمركز المالي —');
const JR = require('../journal'); const ST2 = require('../statements');
const ents = P.distributionEntries();
eq(ents.length, 3, '٣ قيود: توزيع معتمد + سحب مصروف + توزيع الشريك التاني');
const e1 = ents.find((x) => x.kind === 'توزيع أرباح الشركاء' && x.partner === p1);
ok(!!e1, 'قيد توزيع الشريك الأول موجود');
eq(e1.lines[0].debit, 60000, 'مدين «توزيعات أرباح الشركاء» (حقوق ملكية) ٦٠٬٠٠٠');
same(e1.lines[0].group, 'توزيعات أرباح الشركاء', 'مجموعة الطرف المدين = حقوق ملكية');
eq(e1.lines[1].credit, 60000, 'دائن «أرباح موزعة مستحقة للشركاء — محمد الحديدي» ٦٠٬٠٠٠');
same(e1.lines[1].group, 'أرباح موزعة مستحقة للشركاء', 'مجموعة الطرف الدائن = خصوم');
same(e1.lines[1].party, p1, 'القيد مربوط بكود الشريك');
ok(ents.every((e) => { const d = e.lines.reduce((s2, l) => s2 + l.debit, 0), c2 = e.lines.reduce((s2, l) => s2 + l.credit, 0); return Math.abs(d - c2) < 0.01; }), 'كل قيد متوازن (مدين = دائن)');
const e2 = ents.find((x) => x.kind === 'صرف أرباح الشركاء');
ok(!!e2, 'قيد صرف السحب موجود');
eq(e2.lines[0].debit, 20000, 'مدين الالتزام ٢٠٬٠٠٠ عند الصرف');
same(e2.lines[1].group, 'النقدية', 'دائن النقدية');
ok(String(e2.lines[1].account).includes('تحويل بنكي'), 'النقدية بتتفرع بطريقة الصرف (تحويل بنكي)');
const jr = JR.build();
eq(jr.filter((e) => e.partner_entry).length, 3, 'الدفتر فيه نفس الـ٣ قيود');
const tb = ST2.trialBalance('EGP');
const gLiab = tb.groups.find((g) => g.group === 'أرباح موزعة مستحقة للشركاء');
ok(!!gLiab, 'المجموعة ظهرت في ميزان المراجعة');
same(gLiab.type, 'liability', 'مصنّفة خصوم');
eq(gLiab.balance, -80000, 'رصيدها دائن ٨٠٬٠٠٠ = رصيد الخزنة (١٠٠٬٠٠٠ − ٢٠٬٠٠٠)');
const gEq = tb.groups.find((g) => g.group === 'توزيعات أرباح الشركاء');
same(gEq.type, 'equity', 'التوزيعات مصنّفة حقوق ملكية');
eq(gEq.balance, 100000, 'مدين ١٠٠٬٠٠٠ (بيقلل حقوق الملكية)');
ok(tb.balanced, 'ميزان المراجعة متوازن');
const bs = ST2.balanceSheet('EGP');
ok((bs.liabilities || []).some((x) => x.group === 'أرباح موزعة مستحقة للشركاء'), 'المركز المالي بيوري الالتزام تجاه الشركاء');
ok((bs.equity || []).some((x) => x.group === 'توزيعات أرباح الشركاء'), 'المركز المالي بيوري التوزيعات في حقوق الملكية');
ok(bs.balanced, 'المركز المالي متوازن بعد القيود', JSON.stringify({ a: bs.total_assets, l: bs.total_liabilities, e: bs.total_equity }));
const inc2 = ST2.incomeStatement('EGP', '2026-11-01', '2026-11-30');
eq(inc2.net_profit, 100000, 'قائمة الدخل ما اتغيرتش — التوزيع مش مصروف');
const f3 = P.fund('EGP');
eq(f3.totals.ledger_balance, 80000, 'رصيد الخزنة في الشاشة = رصيد حساب الالتزام');
eq(f3.totals.available, 80000, 'المتاح للصرف = رصيد الشجرة (مفيش معلّق)');
require('../gl').ensure();
const acc2100 = D.db.prepare("SELECT code, name, type, grp FROM gl_accounts WHERE code='2100'").get();
ok(!!acc2100 && acc2100.type === 'liability', 'حساب 2100 «أرباح موزعة مستحقة للشركاء» في دليل الحسابات كخصم');
const acc6020 = D.db.prepare("SELECT code, type FROM gl_accounts WHERE code='6020'").get();
ok(!!acc6020 && acc6020.type === 'equity', 'حساب 6020 «توزيعات أرباح الشركاء» في الدليل كحقوق ملكية');

console.log('\n— التركيب —');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(srv.includes("e === 'partner_withdrawals'"), 'قواعد السحب مربوطة بمسار الحفظ');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(app.includes('pagePartnerFund') && app.includes("k === 'partnerfund'"), 'شاشة توزيع وسحب الأرباح موجودة ومتوصلة');
ok(app.includes("NAV.push(['partnerships'") && app.includes("'partnerfund', 'توزيع وسحب الأرباح'"), 'الشاشة في القائمة الجانبية');
const meta = require('../meta');
ok(!!meta.entities.partner_withdrawals, 'كيان السحوبات معرّف');
ok(meta.entities.partner_withdrawals.read.includes('accountant') && !meta.entities.partner_withdrawals.read.includes('reviewer'), 'الصلاحيات: المحاسب يقرا، المراجع المستقل ممنوع');
const pg = fs.readFileSync(path.join(__dirname, '..', 'partnergrants.js'), 'utf8');
ok(pg.includes('partner_withdrawals: { sec:'), 'قسم الحوكمة في منح الشريك بيغطي السحوبات');
const pjs = fs.readFileSync(path.join(__dirname, '..', 'partners.js'), 'utf8');
ok(!/INSERT INTO (gl_entries|gl_lines)/i.test(pjs), 'أرباح الشركاء ما بتكتبش قيود يدوية — القيود مشتقة من نفس السجلات');
ok(pjs.includes('function distributionEntries'), 'القيود بتتولد من دالة واحدة يستخدمها الدفتر والشاشة');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ✓' + passes + ' ✗' + fails);
process.exit(fails ? 1 : 0);
