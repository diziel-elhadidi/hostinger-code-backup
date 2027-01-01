'use strict';
// ١ يناير ٢٠٢٧: التيست ده كان بيقيس قاعدة «ورق الشركة = ٢» · الصح ٣ (السجل + الضريبية + تحقيق الشخصية) بقرار محمد ٣١ ديسمبر (تليجرام 319420724) — مش تعديل عشان التيست يعدّي.
// ============================================================================
// الرحلة التجريبية — صف ٥ (خطوة ٣): «الطلب يوصل للعمليات»
//   العميل يطلب من مساره ⇒ الطلب يظهر في الشاشة اللي العمليات بتقرا منها بكل بياناته.
//   node test/journey-row5.test.js
// ============================================================================
const D = require('../db');
try { D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) {}
const K = require('../compute');
const RQ = require('../reqquote');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

// ١ يناير ٢٠٢٧: النداء جوه D.withTest — فلتر بيانات الاختبار في db.js بيستثني is_test=1 من كل قراءة،
//   فالبوابة مكانتش بتشوف صف العميل اللي التيست زرعه (نفس حل client-docs-gate.test.js).
function call(path, opts) { return D.withTest(() => _call(path, opts)); }
function _call(path, { p, body = {}, kind = 'client' }) {
  const out = { sent: null, err: null };
  try {
    RQ.serve(['portal', ...path], 'POST', {
      u: { username: 'qa-row5' }, b: body, res: {},
      context: () => ({ kind, p, perms: { request: true } }),
      send: (res, code, obj) => { out.sent = obj; out.status = code; return true; },
      bad, nf, forbid
    });
  } catch (e) { out.err = e; }
  return out;
}

const made = [];
function mkClient(name) {
  // ١ يناير ٢٠٢٧: البناء بـSQL مباشر — `D.insert` بيرجّع كود من غير ما يكتب الصف في وضع التست،
  //   فالبوابة كانت بتشوف عميل بلا نوع حساب وترفض الطلب (نفس السبب المسجّل في client-docs-gate.test.js).
  const code = 'QAJ-R5-' + String(2000 + made.length);
  D.db.prepare('INSERT INTO parties(code,name,type,phone,approval,status,client_class,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,1)')
    .run(code, name, 'عميل مباشر', '0100000' + String(2000 + made.length), 'معتمد', 'نشط', 'فرد', D.now());
  made.push(code);
  return code;
}

try {
  const cl = mkClient('QAJ عميل صف ٥');
  D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,stored,created_at,created_by,is_test) VALUES('parties',?,?,?,?,?,?,1)")
    .run(cl, 'بطاقة / سجل تجاري', 'هوية', '/tmp/qa.pdf', D.now(), 'qa-row5');

  // ١) العميل بيعمل طلب عرض من مساره
  let r = call(['quote-req'], { p: { code: cl }, body: { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد تسليح', trucks_needed: 2, truck_type: '' } });
  ok(!r.err && r.sent && Number(r.sent.id) > 0, '١) طلب العرض اتعمل من مسار العميل', String(r.err && r.err.message));
  const qid = r.sent && Number(r.sent.id);

  // ٢) العمليات بتسعّره (ده اللي بيحصل في شاشة العمليات)
  D.db.prepare("UPDATE client_contracts SET price=?, price_cur='EGP', price_by=?, price_at=?, status='مسعّر' WHERE id=?")
    .run(18000, 'qa-ops', D.now(), qid);

  // ٣) العميل بيحوّله لطلب نقل
  r = call(['quote-req', String(qid), 'order'], { p: { code: cl }, body: { tons: 20, trucks_needed: 2 } });
  ok(!r.err && r.sent && !!r.sent.code, '٢) العرض اتحوّل لطلب نقل', String(r.err && r.err.message));
  const code = r.sent && r.sent.code;

  // ٤) الطلب بيظهر في نفس المصدر اللي شاشة العمليات بتقرا منه
  const C = K.computeAll();
  const off = (C.R.offers || []).find((x) => String(x.code) === String(code));
  ok(!!off, '٣) الطلب ظاهر في قايمة الطلبات اللي العمليات بتقراها', 'الكود ' + code);
  if (off) {
    ok(String(off.client) === String(cl), '٣) مربوط بالعميل الصح', String(off.client));
    ok(String(off.from_place).indexOf('القاهرة') === 0 && String(off.to_place).indexOf('الإسكندرية') === 0, '٣) المسار ظاهر', off.from_place + ' → ' + off.to_place);
    ok(String(off.cargo || '').includes('حديد'), '٣) البضاعة ظاهرة', String(off.cargo));
    ok(Number(off.trucks_needed) === 2, '٣) عدد العربيات ظاهر', String(off.trucks_needed));
    ok(String(off.status || '') === 'جديد', '٣) الحالة «جديد» — يعني مستني العمليات', String(off.status));
    ok(String(off.source || '').length > 0, '٣) مصدر الطلب مسجّل (تطبيق/شاشة)', String(off.source));
  }

  // ٥) السعر المعروض اتحفظ على الطلب نفسه (مش ضايع بين العرض والطلب)
  const row = D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code));
  ok(!!row, '٤) صف الطلب موجود في قاعدة البيانات', String(code));
  ok(!!row && String(row.notes || '').includes('18000'), '٤) السعر المعروض مذكور على الطلب', String(row && row.notes).slice(0, 80));
} finally {
  for (const c of made) {
    D.db.prepare('DELETE FROM attachments WHERE entity=? AND ref_code=?').run('parties', c);
    D.db.prepare('DELETE FROM client_contracts WHERE party_code=?').run(c);
    for (const o of D.db.prepare('SELECT code FROM offers WHERE client=?').all(c)) {
      D.db.prepare('DELETE FROM offers WHERE code=?').run(o.code);
    }
    D.db.prepare('DELETE FROM parties WHERE code=?').run(c);
  }
}

console.log(fails ? '\nFAILED row5 — ' + fails + '/' + checks : '\nOK row5 — ' + checks + '/' + checks + ' فحص: الطلب بيوصل للعمليات بكل بياناته');
process.exit(fails ? 1 : 0);
