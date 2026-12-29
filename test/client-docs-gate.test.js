'use strict';
// ============================================================================
// CLIENT-DOCS-GATE — صف ٤ من الرحلة التجريبية (أمر-٢٥٣ · قرار محمد)
//   أوراق العميل إجبارية قبل أي طلب نقل، والهوية من الجلسة مش من الـbody.
//   node test/client-docs-gate.test.js
// ============================================================================
const D = require('../db');
try { D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) {}
const RQ = require('../reqquote');
const DOCS = require('../docs');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

function call(path, { kind = 'client', p, perms = { request: true }, body = {} }) {
  // ٢٨ ديسمبر ٢٠٢٦ (تشخيص client-docs-gate ١١/٢٧): فلتر بيانات الاختبار في db.js بيستثني
  // `is_test=1` من كل قراءة على `parties`/`offers`/`operations`… والصفوف اللي التست بيزرعها
  // بتتوسم is_test=1 — فالبوابة مكانتش بتشوف العميل وترجّع «العميل مش موجود».
  // الحل في التست (مش في الكود): النداء جوه D.withTest() — نفس مفتاح شاشات الإدارة.
  return D.withTest(() => _call(path, { kind, p, perms, body }));
}
function _call(path, { kind = 'client', p, perms = { request: true }, body = {} }) {
  const out = { sent: null, err: null, status: 0 };
  try {
    RQ.serve(['portal', ...path], 'POST', {
      u: { username: 'qa-docs-gate' }, b: body, res: {},
      context: () => ({ kind, p, perms }),
      send: (res, code, obj) => { out.sent = obj; out.status = code; return true; },
      bad, nf, forbid
    });
  } catch (e) { out.err = e; out.status = e.status || 500; }
  return out;
}

const madeParties = [];
function mkParty(name) {
  // ٢٨ ديسمبر ٢٠٢٦: `D.insert` بيرجّع كود من غير ما يكتب الصف في وضع التست، فالطرف ما كانش موجود
  // والبند كله كان بيفشل بـ«العميل مش موجود». البناء بقى بـSQL مباشر زي باقي التستات.
  const code = 'QA-DOCS-' + String(1000 + madeParties.length);
  D.db.prepare('INSERT INTO parties(code,name,type,phone,approval,created_at) VALUES(?,?,?,?,?,?)').run(code, name, 'عميل مباشر', '0100000' + String(1000 + madeParties.length), 'معتمد', D.now());
  D.db.prepare("UPDATE parties SET status='نشط', client_class='فرد', credit_limit=50000, credit_days=30, is_test=1 WHERE code=?").run(code);   // ٢٦ ديسمبر: قاعدة «حد غير مسجل = الآجل ممنوع» (credit-gate.js:136) — التيست محتاج حد مسجّل عشان يقيس بوابة الأوراق مش الائتمان
  madeParties.push(code);
  return code;
}
function addDoc(code, kind) {
  return D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,stored,created_at,created_by,is_test) VALUES('parties',?,?,?,?,?,?,1)")
    .run(code, kind, 'ملف اختبار', '/tmp/qa-doc.pdf', D.now(), 'qa-docs-gate').lastInsertRowid;
}
function cleanup() {
  for (const c of madeParties) {
    D.db.prepare('DELETE FROM attachments WHERE entity=? AND ref_code=?').run('parties', c);
    D.db.prepare('DELETE FROM client_contracts WHERE party_code=?').run(c);
    D.db.prepare('DELETE FROM parties WHERE code=?').run(c);
  }
}

try {
  const cl = mkParty('QAJ عميل بلا أوراق');
  const other = mkParty('QAJ عميل تاني');

  // ---------- ١) عميل بلا أوراق ⇒ طلب العرض مرفوض ----------
  let r = call(['quote-req'], { p: { code: cl }, body: { from_place: 'القاهرة', to_place: 'الإسكندرية' } });
  ok(!!r.err, '١) بلا أوراق: طلب العرض مرفوض', r.sent ? 'عدّى' : '');
  ok(r.status === 400, '١) الرفض ٤٠٠ مش خطأ سيرفر', String(r.status));
  ok(/لازم تكون أوراقك مرفوعة/.test(String(r.err && r.err.message)), '١) الرسالة بتشرح المطلوب', String(r.err && r.err.message));
  ok(/بطاقة الرقم القومي/.test(String(r.err && r.err.message)), '١) الرسالة بتسمّي المطلوب للفرد', String(r.err && r.err.message).slice(0, 80));
  ok(!r.sent, '١) مفيش أي صف اتكتب', JSON.stringify(r.sent));

  // ---------- ٢) ورق من نوع تاني (مش هوية) ⇒ برضه مرفوض ----------
  addDoc(cl, 'عقد تشغيل');
  r = call(['quote-req'], { p: { code: cl }, body: { from_place: 'القاهرة', to_place: 'الإسكندرية' } });
  ok(!!r.err, '٢) مستند من نوع تاني مش بيفتح البوابة', r.sent ? 'عدّى' : '');

  // ---------- ٣) بعد رفع الهوية ⇒ الطلب بيعدّي ----------
  addDoc(cl, 'بطاقة / سجل تجاري');
  r = call(['quote-req'], { p: { code: cl }, body: { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', trucks_needed: 2 } });
  ok(!r.err, '٣) بعد رفع الأوراق: الطلب عدّى', String(r.err && r.err.message));
  ok(!!r.sent && r.sent.ok === true && Number(r.sent.id) > 0, '٣) رجع رقم طلب عرض', JSON.stringify(r.sent));
  const row3 = r.sent && r.sent.id ? D.db.prepare("SELECT * FROM client_contracts WHERE id=? AND kind='quote'").get(Number(r.sent.id)) : null;
  ok(!!row3 && row3.party_code === cl, '٣) الصف اتكتب على العميل الصح', JSON.stringify(row3 && row3.party_code));

  // ---------- ٤) طلب باسم عميل تاني ⇒ الاسم في الـbody بيتطنّش ----------
  r = call(['quote-req'], { p: { code: cl }, body: { from_place: 'الجيزة', to_place: 'بورسعيد', client: other, party_code: other } });
  const row4 = r.sent && r.sent.id ? D.db.prepare("SELECT * FROM client_contracts WHERE id=?").get(Number(r.sent.id)) : null;
  ok(!!row4 && row4.party_code === cl, '٤) الطلب مسجّل على صاحب الجلسة مش على الاسم المبعوت', JSON.stringify(row4 && row4.party_code));
  ok(!!row4 && row4.party_code !== other, '٤) اسم العميل التاني ما اتستخدمش');

  // ---------- ٥) دور غير مسموح ⇒ ٤٠٣ ----------
  r = call(['quote-req'], { kind: 'owner', p: { code: cl }, body: { from_place: 'أ', to_place: 'ب' } });
  ok(!!r.err && r.status === 403, '٥) مش عميل ⇒ مرفوض ٤٠٣', String(r.status) + ' ' + String(r.err && r.err.message));

  // ---------- ٦) تحويل عرض لطلب نقل من غير أوراق ⇒ مرفوض ----------
  const qid = Number(D.db.prepare("INSERT INTO client_contracts (party_code,kind,from_place,to_place,status,price,created_at) VALUES(?,?,?,?,?,?,?)")
    .run(other, 'quote', 'القاهرة', 'أسوان', 'مسعّر', 15000, D.now()).lastInsertRowid);
  r = call(['quote-req', String(qid), 'order'], { p: { code: other }, body: {} });
  ok(!!r.err && /لازم تكون أوراقك مرفوعة/.test(String(r.err.message)), '٦) تحويل العرض من غير أوراق مرفوض', String(r.err && r.err.message));
  ok(!r.sent, '٦) مفيش عرض (offer) اتكتب');

  // ---------- ٧) وبعد ما الأوراق تترفع ⇒ التحويل بيعدّي ----------
  addDoc(other, 'بطاقة / سجل تجاري');
  r = call(['quote-req', String(qid), 'order'], { p: { code: other }, body: {} });
  ok(!r.err && !!r.sent && r.sent.ok === true, '٧) بعد رفع الأوراق: التحويل عدّى', String(r.err && r.err.message));
  // القراءة برضه جوه withTest: العرض اللي الكود كتبه بيتوسم is_test=1 في بيئة التست،
  // والفلتر بيخفيه عن أي SELECT عادي — نفس سبب «العميل مش موجود» فوق.
  const off = r.sent && r.sent.code ? D.withTest(() => D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(r.sent.code))) : null;
  ok(!!off && off.client === other, '٧) العرض (offer) اتكتب على العميل الصح', JSON.stringify(off && off.client));
  if (off) D.withTest(() => D.db.prepare('DELETE FROM offers WHERE code=?').run(String(r.sent.code)));
  // ---------- ٨) العميل بيرفع بنفسه: نوعه من قايمة مسموحة، مش «أخرى» دايمًا ----------
  ok(DOCS.selfDocKind({ kind: 'بطاقة / سجل تجاري' }) === DOCS.KIND.id, '٨) الطرف يقدر يسمّي مستنده «بطاقة / سجل تجاري»', DOCS.selfDocKind({ kind: 'بطاقة / سجل تجاري' }));
  ok(DOCS.selfDocKind({ kind: 'مستند غريب' }) === DOCS.KIND.other, '٨) نوع برّه القايمة بيرجع «أخرى»', DOCS.selfDocKind({ kind: 'مستند غريب' }));   // ٢٦ ديسمبر: «بوليصة شحن» بقت KIND.waybill في UI-159
  ok(DOCS.selfDocKind({}) === DOCS.KIND.other, '٨) من غير نوع ⇒ «أخرى»', DOCS.selfDocKind({}));
  ok(DOCS.selfDocKind({ kind: '  السجل التجاري  ' }) === 'السجل التجاري', '٨) نوع تاني مسموح للهوية بيتبعت زي ما هو');

  // ---------- ٩) اللي بيرفعه العميل بنفسه بيفتح البوابة ----------
  const self = mkParty('QAJ عميل رفع بنفسه');
  r = call(['quote-req'], { p: { code: self }, body: { from_place: 'طنطا', to_place: 'المنصورة' } });
  ok(!!r.err, '٩) قبل الرفع: مرفوض');
  addDoc(self, DOCS.selfDocKind({ kind: 'بطاقة / سجل تجاري' }));
  r = call(['quote-req'], { p: { code: self }, body: { from_place: 'طنطا', to_place: 'المنصورة' } });
  ok(!r.err && !!r.sent && r.sent.ok === true, '٩) بعد ما رفع بنفسه: الطلب عدّى', String(r.err && r.err.message));

  // ---------- ١١) البوابة مربوطة على مسارات الشاشة (requests / contracts) ----------
  const PORTAL_SRC = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'portal.js'), 'utf8');
  ok(PORTAL_SRC.indexOf('CLIENT-DOCS-GATE') > 0, '١١) بوابة الأوراق مربوطة في portal.js');
  ok(PORTAL_SRC.indexOf("p[1] === 'contracts' && (!p[2] || p[3] === 'order')") > 0, '١١) البوابة بتغطي طلب العقد وتحويله لطلب نقل');
  ok(PORTAL_SRC.indexOf("p[1] === 'requests' && !p[3]") > 0, '١١) البوابة بتغطي مسار الطلب المباشر');

  // ---------- ١٠) شاشة المستندات في الويب بتبعت النوع ----------
  const APP = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('kind: docKindSelX.value') > 0, '١٠) شاشة «مستنداتي» بتبعت نوع المستند مع الرفع');
  // ٢٩ ديسمبر ٢٠٢٦: القايمة بقت من رد السيرفر مش مكتوبة بإيد في الشاشة (الكتابة اليدوية كانت بتقفل حساب الشركة)
  ok(APP.indexOf('_kindsAll = Array.isArray(d.types)') > 0, '١٠) قايمة أنواع المستندات بتيجي من رد السيرفر');
  ok(APP.indexOf("h('option', { value: t.ar }") > 0, '١٠) قيمة الخيار هي نص السيرفر بالحرف');
  // CLIENT-DOCS-GATE-PARTIAL (بند الشيت): فرد = بطاقة · شركة = سجل + بطاقة ضريبية · نوع مش مسجّل مابيفتحش البوابة
  { const DQ = require('../docreqs');
    const ind = DQ.requiredFor('فرد') || [], co = DQ.requiredFor('شركة') || [];
    ok(ind.length === 1 && /بطاقة/.test(ind[0]), '١٢) الفرد مطلوب منه البطاقة بس', JSON.stringify(ind));
    ok(co.some(x => /سجل/.test(x)) && co.some(x => /بطاقة/.test(x)), '١٢) الشركة مطلوب منها السجل + البطاقة الضريبية', JSON.stringify(co));
    ok(!(DQ.requiredFor('') || []).length, '١٢) نوع مش مسجّل: مفيش قايمة مطلوبة ⇒ مفيش مستند بيفتح البوابة', JSON.stringify(DQ.requiredFor(''))); }
  { const DQ = require('../docreqs'); const ar = (DQ.TYPES || []).map(t => String(t.ar || ''));
    ok(ar.some(x => /بطاقة/.test(x)) && ar.some(x => /سجل/.test(x)), '١٠) نوع الهوية والسجل موجودين في قايمة السيرفر', JSON.stringify(ar)); }

} finally {
  cleanup();
}

console.log(fails ? '\nFAILED client-docs-gate — ' + fails + '/' + checks : '\nOK client-docs-gate — ' + checks + '/' + checks + ' فحص: أوراق العميل إجبارية قبل الطلب، والهوية من الجلسة');
process.exit(fails ? 1 : 0);
