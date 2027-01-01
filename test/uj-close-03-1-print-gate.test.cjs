'use strict';
/* UJ-CLOSE-03-1 — بوابة الطباعة (قايمة تحقق قبل الطباعة).
   المطلوب في البند: تمنع الطباعة قبل الإثبات، وتسمح بعد الإثبات — تيست للاتجاهين.
   التيست بيثبت:
     · الاتجاه الأول (مقفول): مستند إثبات التسليم مايتطبعش قبل ما الإثبات يترفع، ولا قبل إقفال النقلة → 409.
     · الاتجاه التاني (مفتوح): بعد الإثبات + الإقفال، نفس المستند بيتطبع 200.
     · نفس القاعدة على طباعة البوليصة: المسار بيرجّع 409 PRINT_GATE طول ما فيه شرط ناقص، و200 لما الشروط تقفل.
     · المسودة المطبوعة قبل القفل معلَّمة «مسودة — غير صالحة للشحن».
*/
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ujclose031-');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const D = require('../db');
const B = require('../bol');
const DP = require('../docprint');
const db = D.db;

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', tax: '100-200-300' }, receiver: { name: 'مصنع الإسكندرية' }, broker: { name: 'ديزل' }, operator: { name: 'ناقل معتمد' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' }, ins_policy_no: 'POL-778' },   // 2026-12-22: بوابة رقم وثيقة تأمين الناقل بقت منع افتراضيًا — الوثيقة مسجّلة فالبوليصة بتطلع
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 },
  delivery: {},
};

(async () => {
// ===== ١) مستند إثبات التسليم: مقفول قبل الإثبات، مفتوح بعده =====
console.log('— إثبات التسليم: الاتجاهين —');
const OP = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa03');
const noProof = DP.render('pod', OP);
ok(noProof.ok === false && noProof.status === 409 && noProof.locked === true, 'قبل الإثبات: الطبعة مقفولة (409 locked)', [noProof.ok, noProof.status]);
ok(/إثبات تسليم/.test(String(noProof.error)), 'والسبب مكتوب: مفيش إثبات تسليم مسجّل', noProof.error);
ok(/الطبعة مقفولة/.test(String(noProof.html)) && /مش بيتولّد/.test(String(noProof.html)), 'الصفحة المقفولة بتقول إن المستند نفسه مش بيتولّد (مش تحذير على مستند مطبوع)');

db.prepare('UPDATE operations SET proof_at=?, proof_doc_id=?, proof_by_role=? WHERE code=?').run('2026-12-20T18:00:00Z', 77, 'driver', OP);
const proofNoClose = DP.render('pod', OP);
ok(proofNoClose.ok === false && proofNoClose.status === 409, 'الإثبات اترفع بس النقلة لسه مفتوحة: لسه مقفولة', [proofNoClose.ok, proofNoClose.status]);
ok(/مقفولة/.test(String(proofNoClose.error)), 'والسبب: النقلة لسه مش مقفولة', proofNoClose.error);

db.prepare('UPDATE operations SET closed_at=?, status=? WHERE code=?').run('2026-12-20T20:00:00Z', 'مقفلة مالياً', OP);
const open = DP.render('pod', OP);
ok(open.ok === true && !!open.html, 'بعد الإثبات + الإقفال: المستند بيتطبع (الاتجاه التاني)', [open.ok, open.status]);
ok(/إثبات تسليم البضاعة/.test(String(open.html)) && String(open.html).indexOf(OP) >= 0, 'والمستند المطبوع هو إثبات التسليم للنقلة نفسها');
ok(DP.podLock({ proof_at: 'x', closed_at: 'y' }) === null, 'podLock بترجع مفتوح (null) لما الشرطين متحققين');
ok(/إثبات/.test(String(DP.podLock({}))), 'podLock بترجع سبب القفل الأول (الإثبات)');

// ===== ٢) بوابة طباعة البوليصة: 409 قبل، 200 بعد =====
console.log('— طباعة البوليصة: 409 قبل، 200 بعد —');
function printRoute(bolNo, preview) {
  const out = { status: null, headers: null, body: null };
  const res = { writeHead(s, h) { out.status = s; out.headers = h; }, end(b) { out.body = b; }, setHeader() {}, writeHead2() {} };
  return B.route({
    res, p: ['bol', bolNo, 'print', 'client'], method: 'GET', u: { username: 'qa03', role: 'admin' },
    send: (r, s, b) => { out.status = s; out.body = b; },
    bad: (m) => { const e = new Error(m); e.status = 400; throw e; },
    nf: (m) => { const e = new Error(m); e.status = 404; throw e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
    req: { url: '/api/bol/' + bolNo + '/print' + (preview ? '?preview=1' : ''), headers: { host: 'test.local' } },
    readBody: async () => ({}),
    HttpErr: class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } },
  }).then(() => out);
}
// شروط مفتوحة: نموذج الشروط معتمد + السجل التجاري والرقم الضريبي مسجلين + وعاء الضريبة متأكد
D.setSetting('bol_terms_review', { approved: true, by: 'qa03', at: '2026-12-20T00:00:00Z' });
D.setSetting('company_tax_id', '200-300-400');
D.setSetting('company_cr', 'CR-99881');
D.setSetting('bol_vat_base_ready', true);
D.setSetting('bol_driver_joint_sig_gate', 'off');   // 2026-12-22: الغياب بقى منع — التيست ده عن شروط الطباعة، مش عن توقيع السواق على إقرار التضامن
const OP2 = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa03');
const b = B.issue({ opCode: OP2, woCode: 'WO-9301', snapshot: SNAP, isTest: true }, 'qa03');
const openPrint = await printRoute(b.bol_no);
ok(openPrint.status === 200, 'الشروط مقفولة = الطباعة بتعدي (200)', [openPrint.status, String(openPrint.body).slice(0, 80)]);
ok(openPrint.headers && !openPrint.headers['X-BOL-Print-Gate'], 'ومفيش هيدر قفل على الرد', openPrint.headers);
ok(String(openPrint.body).indexOf('الطباعة مقفولة') < 0, 'والصفحة المطبوعة مفيهاش بلوك القفل');

// البوليصة المتصدرة بتحتفظ بحالة نموذج الشروط وقت إصدارها (lawyer_draft) — فالقفل بيتفتح/يتقفل بشروط الإعدادات الحية:
// السجل التجاري بيتشال = شرط «تسجيل السجل التجاري والرقم الضريبي» بقى ناقص.
D.setSetting('company_cr', '');
const closedPrint = await printRoute(b.bol_no);
ok(closedPrint.status === 409, 'شرط ناقص (السجل التجاري مش مسجل) = 409 PRINT_GATE', [closedPrint.status]);
ok(closedPrint.body && closedPrint.body.code === 'PRINT_GATE' && Array.isArray(closedPrint.body.reasons) && closedPrint.body.reasons.length > 0, 'والرد بكود PRINT_GATE ومعاه أسباب القفل', closedPrint.body);
const draft = await printRoute(b.bol_no, true);   // المعاينة داخل الكونسول: صفحة مسودة معلَّمة، مش مستند صالح
ok(draft.status === 200 && String(draft.body).indexOf('الطباعة مقفولة') >= 0 && String(draft.body).indexOf('مسودة — غير صالحة للشحن') >= 0, 'المعاينة وقت القفل بتطلع معلَّمة «مسودة — غير صالحة للشحن»', [draft.status, String(draft.body).slice(0, 60)]);
ok(draft.headers && draft.headers['X-BOL-Print-Gate'] === 'closed', 'والمعاينة معلَّمة X-BOL-Print-Gate: closed', draft.headers);
const gateJson = await (async () => {
  const out = { status: null, body: null };
  const res = { writeHead() {}, end() {} };
  await B.route({
    res, p: ['bol', 'gate'], method: 'GET', u: { username: 'qa03', role: 'admin' },
    send: (r, s, x) => { out.status = s; out.body = x; },
    bad: (m) => { const e = new Error(m); e.status = 400; throw e; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; }, forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
    req: { url: '/api/bol/gate?op=' + encodeURIComponent(OP2) }, readBody: async () => ({}), HttpErr: class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } },
  });
  return out;
})();
ok(gateJson.status === 200 && gateJson.body && gateJson.body.printable === false, 'قايمة التحقق قبل الطباعة (/api/bol/gate) بتقول «مش جاهزة للطباعة» + الأسباب', [gateJson.status, gateJson.body && gateJson.body.reasons]);
ok(gateJson.body && Array.isArray(gateJson.body.conditions) && gateJson.body.conditions.length > 0, 'وبترجّع القايمة كلها (شرط · مقفول ولا لأ · مين مسؤول)', gateJson.body && gateJson.body.conditions.length);

console.log('\nUJ-CLOSE-03-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL threw: ' + (e && e.stack || e)); process.exit(1); });
