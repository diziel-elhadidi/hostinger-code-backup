'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 60d62c542) ──
//   اتغير إيه: فحص ١٢ كان «المشغّل يقدر يطبع نسخة العميل لما يطلبها صريح» ⇒ بقى «مرفوض». فحوص ٨–١٤ بقت تنادي bol.portalCopyKey بدل ما تقرا جسم الدالة من portal.js بـregex.
//   ليه: نفس قرار محمد M-223. الاختيار اتنقل لمصدر واحد bol.portalCopyKey.
//   القياس المستقل: فحص ١٢ بالشكل القديم لازم يفشل على الكود الجديد، والجديد لازم يفشل على كود release 59a6663d3.
// ============================================================================
// test/bol-print-follows-role.test.js — BOL-PRINT-BY-ROLE على عقد الست نسخ
//   ٢٩ ديسمبر ٢٠٢٦: الدفعة غيّرت العقد من ٣ نسخ (client/owner/carrier) لست نسخ
//   بأكواد: عميل BOL-C-v1 · مشغّل BOL-S-v1 · وكيل BOL-A-v1 · ستاف BOL-T-v1
//   · مستلم BOL-R-v1 · إداري BOL-I-v1 — والنسخة بتتحدد من دور اللي بيطبع.
//   الاختبار بيقرا الكود الحقيقي ويرندر النسخ الست، مش بيدوّر على سطر قديم.
//   node test/bol-print-follows-role.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-BY-ROLE');
const D = N.boot();
const B = N.req('bol');
const db = D.db;
const PORTAL = N.read('portal.js');
const DRIVER = N.read('driver.js');
const BOLSVC = N.read('bol.js');

const CODES = { client: 'BOL-C-v1', carrier: 'BOL-S-v1', agent: 'BOL-A-v1', staff: 'BOL-T-v1', receiver: 'BOL-R-v1', internal: 'BOL-I-v1' };

try {
  // ١) العقد: ست نسخ + كود كل نسخة
  const SET = B.BOL_COPY_SET;
  N.ok(Array.isArray(SET) && SET.length === 6, '١) عقد الطباعة ست نسخ', SET);
  for (const k of Object.keys(CODES)) {
    N.ok(SET.includes(k), '٢) النسخة «' + k + '» ضمن الست', SET);
    N.ok(B.BOL_COPIES[k] && B.BOL_COPIES[k].doc === CODES[k], '٣) كود نسخة ' + k + ' = ' + CODES[k], B.BOL_COPIES[k] && B.BOL_COPIES[k].doc);
  }
  N.ok(new Set(Object.values(CODES)).size === 6, '٤) الأكواد الستة مختلفة عن بعضها');
  N.ok(B.BOL_COPIES.receiver.doc === B.BOL_COPIES.consignee.doc, '٥) نسخة المستلم والمناديب بنفس الكود (مش كود العميل)');

  // ٢) كل نسخة بتطبع بكودها فعلًا (رندر حقيقي)
  db.prepare("INSERT INTO operations(code,offer,truck,cargo,status,is_test) VALUES(?,?,?,?,?,?)").run('OP-PR-1', 'OF-PR', 'TRK-PR', 'أسمنت', 'في الطريق', 0);
  const bol = B.issue({ opCode: 'OP-PR-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسيوط' }, cargo: { desc: 'أسمنت', tons: 25 }, truck: { plate: 'TRK-PR' }, parties: { receiver: { name: 'مخازن الصعيد', phone: '0100' } }, money: { client_total: 40000, supplier_total: 35000, admin3: 1050 } }, isTest: true }, 'mohamed');
  for (const [k, code] of Object.entries(CODES)) {
    let html = '';
    try { html = B.printHtml(Object.assign({}, bol, { signatures: [] }), k, { gate: false }) || ''; } catch (e) { html = ''; }
    N.ok(html.includes(code), '٦) طباعة نسخة ' + k + ' بتحمل كودها ' + code);
  }
  const intHtml = B.printHtml(Object.assign({}, bol, { signatures: [] }), 'internal', { gate: false });
  const cliHtml = B.printHtml(Object.assign({}, bol, { signatures: [] }), 'client', { gate: false });
  N.ok(/داخلي — تكلفة ديزل/.test(intHtml) && !/داخلي — تكلفة ديزل/.test(cliHtml), '٧) قسم «داخلي — تكلفة ديزل» على النسخة الداخلية بس');

  // ٣) مين بيطبع إيه — البوابة: النسخة من دور الطابع (الكود الحقيقي في portal.js)
  // قرار محمد M-223 (١ يناير ٢٠٢٧): الاختيار بقى في bol.portalCopyKey (مصدر واحد)، ونسخة العميل للعميل بس.
  const m = /BOL\.portalCopyKey\(x\.kind, _reqCopy\)/.test(PORTAL) && typeof B.portalCopyKey === 'function';
  N.ok(!!m, '٨) البوابة بتحدد النسخة بدالة على دور الطابع — مفيش «client» ثابت');
  if (m) {
    const pick = (x, rq) => { const r = B.portalCopyKey(x.kind, rq); return r.forbidden ? 'FORBIDDEN' : r.key; };
    N.ok(pick({ kind: 'client' }, '') === 'client', '٩) العميل بيطبع نسخة العميل', pick({ kind: 'client' }, ''));
    N.ok(pick({ kind: 'owner' }, '') === 'owner', '١٠) مالك العربية بيطبع نسخته', pick({ kind: 'owner' }, ''));
    N.ok(pick({ kind: 'supplier' }, '') === 'carrier', '١١) المشغّل بيطبع نسخة المشغّل', pick({ kind: 'supplier' }, ''));
    N.ok(pick({ kind: 'supplier' }, 'client') === 'FORBIDDEN', '١٢) المشغّل مايقدرش يطبع نسخة العميل حتى لو طلبها صريح (M-223)');
    N.ok(pick({ kind: 'client' }, 'carrier') === 'client', '١٣) الطلب الصريح مابيخلّيش العميل ياخد نسخة المشغّل');
    for (const kind of ['client', 'owner', 'supplier', 'agent']) {
      const kk = pick({ kind }, '');
      N.ok(!!B.BOL_COPIES[kk] && !!B.BOL_COPIES[kk].doc, '١٤) كل أدوار البوابة بتطلع نسخة معروفة بكود (' + kind + ' ⇒ ' + kk + ')', kk);
    }
  }
  N.ok(PORTAL.indexOf("BOL.printHtml(Object.assign({}, row, { signatures: sigs }), 'client',") < 0, '١٥) مفيش «client» ثابت في طباعة البوابة');

  // ٤) تطبيق السواق بيطبع نسخة السواق بكودها
  N.ok(/BOL\.printHtml\([\s\S]{0,120}'driver'/.test(DRIVER), '١٦) تطبيق السواق بيطبع نسخة السواق');
  N.ok(B.BOL_COPIES.driver && B.BOL_COPIES.driver.doc === 'BOL-D-v1', '١٧) كود نسخة السواق BOL-D-v1');

  // ٥) الكونسول: النسخة من الرابط، والافتراضي نسخة العميل
  N.ok(/const copy = p\[3\] \|\| 'client';/.test(BOLSVC), '١٨) مسار الطباعة في الكونسول بياخد النسخة من الرابط (افتراضي: العميل)');
  N.ok(/if \(copyKey === 'internal'\)/.test(BOLSVC), '١٩) النسخة الداخلية ليها معاملة خاصة (سطر الإداري)');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
