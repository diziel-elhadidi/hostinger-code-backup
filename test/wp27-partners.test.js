'use strict';
// test/wp27-partners.test.js — WP-27 حوكمة الشركاء والقرارات (١٢ بند).
//   node test/wp27-partners.test.js
// بيشتغل على قاعدة فاضية في .testdata/wp27 — مفيش أي لمس لقاعدة test ولا prod.
// الحارس (envguard) بيتم استبداله بنسخة اختبار زي باقي اختبارات المستودع اللي بتشتغل على قاعدة فاضية.
const path = require('node:path'); const fs = require('node:fs');

const DIR = process.env.WP27_DIR || path.join(__dirname, '..', '.testdata', 'wp27');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const K = require('../compute');
const P = require('../partners');
const G = require('../governance');

let fails = 0; let passes = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else { passes++; console.log('✓ ' + label); } };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, 'متوقع ' + want + ' · طلع ' + got);
const same = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);
const badThrow = (fn, frag, label) => { try { fn(); ok(false, label, 'ما رفضش'); } catch (e) { ok(String(e.message).includes(frag), label, 'رسالة غير متوقعة: ' + e.message); } };

// ---------- أدوات ----------
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const mkUser = (username, role, extra) => Object.assign({ username, role, name: username }, extra || {});
const addPartner = (row) => D.insert('partners', Object.assign({ join_date: '2026-01-01', status: 'نشط', kind: 'شريك حصص', agreement_no: 'AGR-1' }, row), 'test');
const addMove = (row) => D.insert('partner_shares', Object.assign({ date: '2026-01-02' }, row), 'test');
const shareOf = (code) => { const s = P.shareMap().get(String(code)); return s ? s.now : null; };

// ---------- ١) ورق الحوكمة (خطوة ١ و٢) ----------
console.log('\n— ورق الحوكمة —');
const docs0 = G.list();
same(docs0.length, 4, 'أربع مستندات حوكمة متسجلة (اجتماعات، تعارض مصالح، اتفاقية، إنهاء)');
ok(docs0.every((d) => d.status === 'مسودة'), 'كل المستندات بتبدأ «مسودة» — مفيش اعتماد باسم حد من غير إيده');
ok(docs0.every((d) => d.version === 1), 'كل المستندات نسخة ١');

const ap = G.approve('meetings', 'admin');
same(ap.status, 'معتمد', 'اعتماد «نظام اجتماعات الشركاء» بيسجل الحالة «معتمد»');
same(ap.approved_by, 'admin', 'اعتماد المستند بيتسجل باسم اللي اعتمده');
ok(D.db.prepare("SELECT 1 x FROM audit WHERE action='gov_doc_approve' AND code='meetings'").get(), 'اعتماد المستند في سجل التدقيق');

const pub = G.publish('meetings', 'admin');
ok(/^DOC-\d{5}$/.test(String(pub.code)), 'رفع المستند في مستودع المستندات بيرجع رقم مستند', pub.code);
const docRow = D.db.prepare('SELECT * FROM documents WHERE id=?').get(pub.doc_id);
ok(!!docRow && docRow.section === 'official', 'المستند اتحفظ في قسم «الورق الرسمي»');
ok(!!docRow && fs.existsSync(path.join(require('../documents').DIR, docRow.stored)), 'ملف المستند موجود في docstore (مش في مسار عام)');
const pub2 = G.publish('meetings', 'admin');
ok(pub2.already === true && pub2.code === pub.code, 'رفع تاني للمستند نفسه ما بيعملش نسخة مكررة');

// ---------- ٢) الشركاء والحصص (خطوة ٣) ----------
console.log('\n— الشركاء والحصص —');
D.db.prepare("INSERT INTO users(username,role,name,active,created_at) VALUES('partner1','partner_owner','شريك أول',1,?)").run(D.now());
D.db.prepare("INSERT INTO users(username,role,name,active,created_at) VALUES('acc1','accountant','محاسب',1,?)").run(D.now());

badThrow(() => P.checkRow('partners', {}, { name: 'س', status: 'نشط', kind: 'شريك حصص', agreement_no: '' }, null, bad), 'اتفاقية', 'شريك نشط من غير اتفاقية بيترفض');
badThrow(() => P.checkRow('partners', {}, { name: 'س', status: 'نشط', kind: 'شريك حصص', agreement_no: 'A', share_pct: 1.2 }, null, bad), '٠ و١٠٠', 'نسبة حصة أكبر من ١٠٠ بتترفض');
badThrow(() => P.checkRow('partners', {}, { name: 'س', status: 'نشط', kind: 'شريك حصص', agreement_no: 'A', share_pct: 0.1, username: 'acc1' }, null, bad), 'شريك الشركة', 'ربط حساب دوره مش «شريك الشركة» بيترفض');
P.checkRow('partners', {}, { name: 'س', status: 'نشط', kind: 'شريك حصص', agreement_no: 'A', share_pct: 0.1, username: 'partner1' }, null, bad);
ok(true, 'ربط حساب «شريك الشركة» بيعدي');

const p1 = addPartner({ name: 'محمد الحديدي', share_pct: 0.6, capital: 600000, username: 'partner1', party: '' });
const p2 = addPartner({ name: 'شريك تاني', share_pct: 0.4, capital: 400000, commission_pct: 0.05 });
eq(shareOf(p1), 0.6, 'الحصة الحالية = الافتتاحية قبل أي حركة');
badThrow(() => P.checkRow('partner_shares', {}, { partner: p1, kind: 'نقل', pct: 0.1, from_partner: p1 }, null, bad), 'واحد', 'النقل من الشريك لنفسه بيترفض');
badThrow(() => P.checkRow('partner_shares', {}, { partner: p1, kind: 'إصدار', pct: 0.5 }, null, bad), 'أكبر من ١٠٠', 'إصدار بيخلي مجموع الحصص ١١٠٪ بيترفض');
badThrow(() => P.checkRow('partner_shares', {}, { partner: p2, kind: 'تخفيض', pct: 0.5 }, null, bad), 'مش ممكن تخفيض', 'تخفيض أكبر من الحصة بيترفض');
badThrow(() => P.checkRow('partner_shares', {}, { partner: p1, kind: 'نقل', pct: 0.05, from_partner: '' }, null, bad), 'المنقول منه', 'نقل من غير شريك منقول منه بيترفض');
P.checkRow('partner_shares', {}, { partner: p2, kind: 'نقل', pct: 0.1, from_partner: p1 }, null, bad);
ok(true, 'نقل ١٠٪ من شريك لشريك بيعدي (المجموع لسه ١٠٠٪)');
addMove({ partner: p2, kind: 'نقل', pct: 0.1, from_partner: p1 });
eq(shareOf(p1), 0.5, 'الشريك المنقول منه نزل ٥٠٪');
eq(shareOf(p2), 0.5, 'الشريك المنقول له طلع ٥٠٪');
eq(P.totalShares([...P.shareMap().values()]), 1, 'مجموع الحصص فضل ١٠٠٪ بعد النقل');
const p4 = addPartner({ name: 'شريك موقوف', share_pct: 0.05, status: 'موقوف' });
badThrow(() => P.checkRow('partners', {}, { name: 'شريك موقوف', status: 'منسحب', kind: 'شريك حصص', agreement_no: 'A', exit_date: '2026-12-31' }, { code: p4 }, bad), 'حصة', 'انسحاب شريك لسه له حصة بيترفض');
P.checkRow('partner_shares', {}, { partner: p4, kind: 'استرداد', pct: 0.05 }, null, bad);
addMove({ partner: p4, kind: 'استرداد', pct: 0.05 });
eq(shareOf(p4), 0, 'استرداد الحصة بيرجعها صفر');
P.checkRow('partners', {}, { name: 'شريك موقوف', status: 'منسحب', kind: 'شريك حصص', agreement_no: 'A', exit_date: '2026-12-31' }, { code: p4 }, bad);
ok(true, 'انسحاب شريك حصته صفر بتاريخ انسحاب بيعدي');

// اتفاقية الشريك §٦: نقل الحصة لطرف خارجي بموافقة ٧٥٪
console.log('\n— نقل الحصة لطرف خارجي —');
const outsider = addPartner({ name: 'شريك جديد من بره', share_pct: 0, kind: 'شريك حصص', status: 'موقوف' });
badThrow(() => P.checkRow('partner_shares', {}, { partner: outsider, kind: 'نقل', pct: 0.05, from_partner: p1 }, null, bad), '٧٥٪', 'نقل لطرف خارجي من غير موافقة ٧٥٪ بيترفض');
badThrow(() => P.checkRow('partner_shares', {}, { partner: outsider, kind: 'نقل', pct: 0.05, from_partner: p1, consent_pct: 0.5 }, null, bad), '٧٥٪', 'موافقة ٥٠٪ مش كفاية');
badThrow(() => P.checkRow('partner_shares', {}, { partner: outsider, kind: 'نقل', pct: 0.05, from_partner: p1, consent_pct: 0.75 }, null, bad), 'مرجع الموافقة', 'موافقة ٧٥٪ من غير مستند بتترفض');
P.checkRow('partner_shares', {}, { partner: outsider, kind: 'نقل', pct: 0.05, from_partner: p1, consent_pct: 0.75, consent_ref: 'محضر PM-001' }, null, bad);
ok(true, 'نقل لطرف خارجي بموافقة ٧٥٪ ومحضر بيعدي');
P.checkRow('partner_shares', {}, { partner: p2, kind: 'نقل', pct: 0.05, from_partner: p1 }, null, bad);
ok(true, 'نقل بين شريكين موجودين مش محتاج ٧٥٪ (حق أولوية، مش طرف خارجي)');
const newP = addPartner({ name: 'شريك إصدار', share_pct: 0, kind: 'شريك حصص', status: 'موقوف' });
badThrow(() => P.checkRow('partner_shares', {}, { partner: newP, kind: 'إصدار', pct: 0.05 }, null, bad), '٧٥٪', 'إصدار حصة لشريك جديد من غير موافقة بيترفض');

// النصاب من الحضور
const q = P.quorumFromAttendees('محمد الحديدي — شريك تاني');
eq(q.pct, 1, 'النصاب بيتحسب من أسماء الحاضرين (١٠٠٪)');
ok(q.ok, 'النصاب مكتمل');
badThrow(() => P.checkRow('partner_meetings', {}, { status: 'معتمد', quorum_ok: 'لا', decisions: 'قرار' }, null, bad), 'النصاب', 'اعتماد اجتماع من غير نصاب بيترفض');
badThrow(() => P.checkRow('partner_meetings', {}, { status: 'معتمد', quorum_ok: 'نعم', decisions: '' }, null, bad), 'قرارات', 'اعتماد اجتماع من غير قرارات بيترفض');

// ---------- ٣) توزيع الأرباح (خطوة ٤) ----------
console.log('\n— توزيع الأرباح —');
const stPath = require.resolve('../statements');
const realStatements = require('../statements');
const stub = (net) => { require.cache[stPath] = { id: stPath, filename: stPath, loaded: true, exports: Object.assign({}, realStatements, { incomeStatement: () => ({ cur: 'EGP', total_revenue: 500000, total_expenses: 500000 - net, net_profit: net, deferred_revenue: 0 }) }) }; };
const restore = () => { require.cache[stPath] = { id: stPath, filename: stPath, loaded: true, exports: realStatements }; };

// p1 = 50٪ · p2 = 50٪
const M1 = '2026-11';
stub(100000);
const pl = P.plan(M1, 'EGP');
eq(pl.figures.net_profit, 100000, 'صافي الربح بييجي من قائمة الدخل');
eq(pl.total_share_pct, 1, 'مجموع الحصص في الخطة ١٠٠٪');
const a1 = pl.rows.find((r) => r.partner === p1), a2 = pl.rows.find((r) => r.partner === p2);
eq(a1.amount, 50000, 'نصيب الشريك ٥٠٪ = ٥٠٬٠٠٠ من ١٠٠٬٠٠٠');
eq(a2.amount, 50000, 'نصيب الشريك التاني ٥٠٬٠٠٠');
eq(pl.rows.reduce((s, r) => s + r.amount, 0), 100000, 'مجموع التوزيع = صافي الربح (الحصص ١٠٠٪)');

const c1 = P.commit(M1, 'EGP', 'admin');
same(c1.saved.length, 2, 'اعتماد التوزيع بيكتب سطر لكل شريك');
const rows1 = D.db.prepare('SELECT * FROM partner_distributions WHERE period=?').all(M1);
same(rows1.length, 2, 'سطرين توزيع في القاعدة');
ok(rows1.every((r) => r.status === 'محسوب'), 'السطور بتبدأ «محسوب»');
const c2 = P.commit(M1, 'EGP', 'admin');
same(D.db.prepare('SELECT COUNT(*) c FROM partner_distributions WHERE period=?').get(M1).c, 2, 'إعادة الحساب ما بتعملش سطور مكررة');
same(c2.saved.length, 2, 'إعادة الحساب بتحدّث نفس السطور');

D.db.prepare("UPDATE partner_distributions SET status='معتمد', amount=48000 WHERE period=? AND partner=?").run(M1, p1);
const c3 = P.commit(M1, 'EGP', 'admin');
ok(c3.skipped.length === 1 && c3.skipped[0].partner === p1, 'السطر المعتمد بيتخطى في إعادة الحساب');
eq(D.db.prepare('SELECT amount FROM partner_distributions WHERE period=? AND partner=?').get(M1, p1).amount, 48000, 'مبلغ السطر المعتمد ما اتغيّرش');

stub(-5000);
const plLoss = P.plan('2026-10', 'EGP');
ok(plLoss.rows.every((r) => r.amount === 0), 'شهر خسارة = توزيع صفر (مفيش توزيع خسارة)');

// ---------- ٤) المستحقات والتقرير ----------
console.log('\n— المستحقات والتقرير —');
const dues = P.duesFor(p1, M1, 'EGP');
eq(dues.due, 48000, 'المستحق = التوزيع المعتمد غير المصروف');
D.db.prepare("INSERT INTO partner_distributions(code,period,partner,cur,share_pct,net_profit,amount,commission,status,created_at) VALUES('PD-X','2026-09',?,'EGP',0.5,10000,5000,0,'مدفوع',?)").run(p2, D.now());
const dues2 = P.duesFor(p2, M1, 'EGP');
eq(dues2.paid, 5000, 'التوزيع المصروف بيتحسب في المدفوع');
eq(dues2.pending, 50000, 'التوزيع المحسوب غير المعتمد بيتحسب «بانتظار الاعتماد»');

stub(100000);
const rep = P.monthlyReport(M1, 'EGP');
eq(rep.company.net_profit, 100000, 'التقرير الشهري فيه صافي ربح الشهر');
same(rep.period, M1, 'التقرير الشهري بتاريخ الشهر');
eq(rep.partners.length, 2, 'التقرير فيه سطر لكل شريك');
ok(rep.notes.some((n) => n.includes('statements.js')), 'التقرير بيقول إن الأرقام من قائمة الدخل');
ok(typeof rep.distribution.total === 'number', 'التقرير فيه إجمالي التوزيع المسجل');

// ---------- ٥) الشريك نفسه (RBAC) ----------
console.log('\n— الشريك يشوف حصته بس —');
const uPartner = mkUser('partner1', 'accountant', { _pg: { sections: { governance: 'view' }, sensitive: {}, fin_manage: 0 } });
const f1 = P.rowFilter(uPartner, 'partners');
ok(!!f1 && f1({ code: p1 }) === true && f1({ code: p2 }) === false, 'فلتر الصفوف: الشريك يشوف سجله هو بس');
const fd = P.rowFilter(uPartner, 'partner_distributions');
ok(!!fd && fd({ partner: p1 }) === true && fd({ partner: p2 }) === false, 'فلتر التوزيعات: سطور الشريك بس');
ok(P.rowFilter(mkUser('acc1', 'accountant'), 'partners') === null, 'المحاسب مش شريك — مفيش فلتر (بيشوف الكل حسب صلاحيته)');
const sv = P.selfView(uPartner, M1, 'EGP');
ok(sv.partner && sv.partner.code === p1, 'الشريك بياخد سجله هو من /api/partners/me');
ok(sv.company === null && sv.company_hidden === true, 'أرقام الشركة متخفية من غير منحة «الأرباح والهوامش»');
const sv2 = P.selfView(Object.assign({}, uPartner, { _pg: { sections: { governance: 'view' }, sensitive: { profits: true }, fin_manage: 0 } }), M1, 'EGP');
ok(sv2.company && sv2.company.net_profit === 100000, 'بمنحة الأرباح الشريك بيشوف صافي ربح الشهر');

// ---------- ٥.١) ورق الحوكمة: أرقام صح في النموذج ----------
console.log('\n— نموذج الاتفاقية —');
G.ensure();
const ag = G.render('agreement', p1);
const agBody = String(ag.body);
ok(agBody.includes('60٪'), 'الحصة بتطبع نسبة 60٪ مش الكسر 0.6', (agBody.match(/حصة الطرف الثاني[^\n]*/) || [''])[0]);
ok(!/0\.6٪/.test(agBody), 'مفيش كسر خام في الوثيقة');
ok(agBody.includes('600,000'), 'رأس المال مطبوع بفواصل', (agBody.match(/رأس مال مدفوع[^\n]*/) || [''])[0]);
const term = G.render('termination', p1);
ok(String(term.body).includes('60٪'), 'وثيقة الإنهاء كمان بتطبع النسبة صح', (String(term.body).match(/حصة الشريك[^\n]*/) || [''])[0]);
ok(/عدم المنافسة ١٢ شهرًا/.test(agBody) && /عدم المنافسة لمدة ١٢ شهرًا/.test(String(term.body)), 'مدة عدم المنافسة ١٢ شهر في الوثيقتين (مفيش تعارض ٢٤/١٢)');
ok(!/عدم المنافسة[^\n]*٢٤ شهرًا/.test(agBody), 'الاتفاقية ما بتوعدش بـ٢٤ شهر عدم منافسة');

// ---------- ٥.٢) المحضر بعد الاعتماد مقفول ----------
console.log('\n— قفل المحضر المعتمد —');
const bad2 = (m) => { const e = new Error(m); e.status = 400; throw e; };
const mt = { code: 'PM-900', date: '2026-12-10', kind: 'عادي', title: 'اجتماع اختبار القفل', attendees: 'محمد الحديدي', decisions: 'اعتماد التوزيع', status: 'معتمد' };
P.checkRow('partner_meetings', {}, mt, { code: 'PM-900', status: 'مسودة' }, bad2);
ok(true, 'تعديل اجتماع مسودة مسموح');
let locked = null;
try { P.checkRow('partner_meetings', {}, Object.assign({}, mt, { decisions: 'قرار متغير' }), { code: 'PM-900', status: 'معتمد' }, bad2); } catch (e) { locked = e.message; }
ok(!!locked && locked.includes('التعديل بعد الاعتماد ممنوع'), 'تعديل محضر معتمد بيترفض', locked || 'ما رفضش');
ok(!!locked && locked.includes('ملحق'), 'الرسالة بترشد لملحق اجتماع جديد');
let pendOk = true;
try { P.checkRow('partner_meetings', {}, Object.assign({}, mt, { status: 'معتمد' }), { code: 'PM-901', status: 'مسودة' }, bad2); } catch (e) { pendOk = false; }
ok(pendOk, 'اعتماد محضر مسودة لسه مسموح (القفل بعد الاعتماد بس)');
ok(/حسب سياسة الاحتفاظ المعتمدة/.test(require('fs').readFileSync(path.join(__dirname, '..', 'governance-docs.js'), 'utf8')), 'مدة الاحتفاظ مكتوبة «حسب السياسة» مش رقم مثبت');
ok(!/تُحفظ ٧ سنوات/.test(require('fs').readFileSync(path.join(__dirname, '..', 'governance-docs.js'), 'utf8')), 'مفيش رقم احتفاظ مثبت في الوثائق');

// ---------- ٦) تبادل البيانات على الـAPI الخارجي ----------
console.log('\n— API الشريك —');
const crypto = require('node:crypto');
const party = D.insert('parties', { name: 'شريك تجاري', type: 'بروكر', status: 'نشط' }, 'test');
const p3 = addPartner({ name: 'شريك تجاري', share_pct: 0, kind: 'شريك تجاري', commission_pct: 0.04, party });
const API = require('../public-api');
const rawKey = 'dzk_test_wp27_key';
D.db.prepare('INSERT INTO api_keys(name,prefix,hash,side,party,scopes,rate_limit,status,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run('شريك', rawKey.slice(0, 12), crypto.createHash('sha256').update(rawKey).digest('hex'), 'client', party, JSON.stringify(['read:partners']), 60, 'active', D.now(), 'admin');
async function apiCall(pth, key) {
  const out = { status: null, payload: null };
  const send = (r, code, payload) => { out.status = code; out.payload = payload; };
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  const u2 = new URL('http://x/api/v1/' + pth);
  try {
    await API.route({ req: { url: u2.pathname + u2.search, method: 'GET', headers: { 'x-api-key': key, host: 'x' } }, res: {}, url: u2, p: ['v1'].concat(pth.split('/')), method: 'GET', u: null, send, readBody: async () => ({}), bad: mk(400, 'bad'), forbid: mk(403, 'forbid'), nf: mk(404, 'nf'), HttpErr: class extends Error { constructor(s, m) { super(m); this.status = s; } }, ip: '127.0.0.1' });
  } catch (e) { out.status = e.status || 500; out.error = e.message; }
  return out;
}
(async () => {
  const s1 = await apiCall('partner/summary', rawKey);
  same(s1.status, 200, 'ملخص الشريك بيرد ٢٠٠ بمفتاح فيه read:partners');
  ok(s1.payload && s1.payload.partner && s1.payload.partner.code === p3, 'الملخص بيرجع سجل الشريك المرتبط بطرف المفتاح');
  ok(s1.payload && s1.payload.dues && typeof s1.payload.dues.due === 'number', 'الملخص فيه المستحقات');
  ok(s1.payload && s1.payload.performance && Array.isArray(s1.payload.performance.by_month), 'الملخص فيه أداء الشريك');
  const s2 = await apiCall('partner/summary', 'dzk_wrong_key');
  same(s2.status, 401, 'مفتاح غلط بيترفض ٤٠١');
  const otherParty = D.insert('parties', { name: 'عميل عادي', type: 'عميل مباشر', status: 'نشط' }, 'test');
  D.db.prepare('INSERT INTO api_keys(name,prefix,hash,side,party,scopes,rate_limit,status,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run('عميل', 'dzk_cli', crypto.createHash('sha256').update('dzk_client_key').digest('hex'), 'client', otherParty, JSON.stringify(['read:partners']), 60, 'active', D.now(), 'admin');
  const s3 = await apiCall('partner/summary', 'dzk_client_key');
  same(s3.status, 404, 'مفتاح طرف مش شريك بيرد ٤٠٤ (مفيش تسريب)');
  const s4 = await apiCall('partner/summary', rawKey.replace('x', 'x'));
  ok(s4.status === 200, 'نفس المفتاح بيرجع نفس البيانات (مفيش حالة)');

  // ---------- ٧) الأرقام من قائمة الدخل الحقيقية (مش رقم مكتوب) ----------
  console.log('\n— الربط بقائمة الدخل الحقيقية —');
  restore();
  const M2 = '2026-12';
  D.insert('expenses', { date: M2 + '-05', category: 'إيجار', amount: 12000, status: 'معتمد', payee: 'مكتب' }, 'test');
  // 2026-12-22 (قرار main): الفحص بيتأكد من الوصلة نفسها — incomeStatement هو اللي partners.figures
  // بينادي عليه — مع showTest=true. السبب: أي صف بيتكتب في بيئة test بياخد is_test=1 تلقائيًا
  // (db.js:602)، ودفتر اليومية بيستثني is_test افتراضيًا (journal.js:16)، فالسؤال هنا عن الربط
  // «مصروف معتمد → قائمة الدخل» مش عن فلتر بيانات الاختبار.
  const realF = P.figures(M2, 'EGP');
  const S = require('../statements');
  const inc = S.incomeStatement('EGP', M2 + '-01', M2 + '-31', true);
  ok(inc.total_expenses >= 12000, 'المصروف المعتمد ظهر في قائمة الدخل اللي التوزيع بيقرا منها', inc.total_expenses);
  const plReal = P.plan(M2, 'EGP');
  ok(plReal.rows.every((r) => r.amount === 0), 'شهر مصروفاته أكتر من إيراداته = توزيع صفر');
  eq(plReal.figures.net_profit, realF.net_profit, 'الخطة ماشية على نفس رقم قائمة الدخل');

  // ---------- ٨) التركيب في السيرفر (مفيش شاشة أو قاعدة بتشتغل لوحدها) ----------
  console.log('\n— التركيب —');
  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(srv.includes("require('./partners').checkRow("), 'قواعد الشركاء مربوطة بمسار الحفظ في server.js');
  ok(srv.includes("require('./partners').route("), 'مسارات الشركاء مربوطة في server.js');
  ok(srv.includes("require('./governance').route("), 'مسارات ورق الحوكمة مربوطة في server.js');
  ok(srv.includes("require('./partners').rowFilter("), 'فلتر صفوف الشريك متطبق على مسار الكيانات العام');
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(app.includes("k === 'partnerfinance'") && app.includes('pagePartnerFinance'), 'شاشة الحصص والتوزيع موجودة في الواجهة');
  ok(app.includes("k === 'governance'") && app.includes('pageGovernance'), 'شاشة ورق الحوكمة موجودة في الواجهة');
  ok(app.includes("NAV.push(['partnerships'"), 'سجل الشركاء في القائمة الجانبية');
  const meta = require('../meta');
  ok(!!meta.entities.partners && !!meta.entities.partner_shares && !!meta.entities.partner_meetings && !!meta.entities.partner_distributions, 'الكيانات الأربعة معرّفة في meta.js');
  ok(meta.entities.partners.read.includes('accountant') && !meta.entities.partners.update.includes('accountant'), 'المحاسب يقرا الشركاء وما يعدلهمش');
  ok(!meta.entities.partners.read.includes('reviewer'), 'المراجع المستقل مالوش وصول لكيانات الشركاء');
  const pg = require('../partnergrants');
  const pgSrc = fs.readFileSync(path.join(__dirname, '..', 'partnergrants.js'), 'utf8');
  ok(pgSrc.includes("governance: 'الحوكمة والشراكة'") && pgSrc.includes('partners: { sec:'), 'قسم الحوكمة مضاف لمنح الشريك (مفيش كسر للبوابة)');

  console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ✓' + passes + ' ✗' + fails);
  process.exit(fails ? 1 : 0);
})();
