'use strict';
// ============================================================================
// test/BOL-ISSUE-ERROR-GENERIC.test.js — البند: BOL-ISSUE-ERROR-GENERIC (صف ٢٩٢٧)
//   إصدار البوليصة كان بيرمي 400 BOL_ROUTE_MISSING **لأي سبب** — نفس الاسم لكل حقل ناقص،
//   فالموظف مايعرفش يصلح إيه. المطلوب: الخطأ يقول بالعربي الحقل الناقص بالظبط،
//   ويوصّل قايمة منظمة (مفتاح + اسم + مين يصلحه) للشاشة، ويتسجل في التدقيق.
//   node test/BOL-ISSUE-ERROR-GENERIC.test.js
// ============================================================================
const N = require('./_named')('BOL-ISSUE-ERROR-GENERIC');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

const GOOD = {
  route: { from_place: 'القاهرة', to_place: 'أسيوط' },
  cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'ABC-1', driver: { name: 'سيد', license_no: 'LIC-9', phone: '0100' } },
  parties: { receiver: { name: 'مخزن', phone: '0100' } },
  money: { client_total: 1000 },
};
const clone = (x) => JSON.parse(JSON.stringify(x));
const grab = (fn) => { try { fn(); return null; } catch (e) { return e; } };

try {
  // ١) لقطة فاضية: كل الحقول الناقصة بأساميها
  const e1 = grab(() => B.issue({ opCode: 'OP-EG-1', snapshot: { route: {}, truck: {}, money: {}, parties: {} }, isTest: false }, 'm'));
  N.ok(!!e1, '١) الإصدار بيرفض اللقطة الفاضية');
  N.ok(e1.code === 'BOL_ROUTE_MISSING' && e1.status === 400, '٢) الكود والحالة زي الأول (BOL_ROUTE_MISSING · 400)');
  N.ok(Array.isArray(e1.missing) && e1.missing.length === 8, '٣) قايمة منظمة بكل الناقص (٨ حقول)', e1.missing && e1.missing.length);
  N.ok(e1.missing.every((x) => x && x.key && x.label && x.owner), '٤) كل عنصر فيه مفتاح + اسم عربي + مين يصلحه');
  const labels = e1.missing.map((x) => x.label).join(' | ');
  for (const l of ['مكان التحميل', 'مكان التنزيل', 'لوحة العربية', 'اسم السائق', 'رقم رخصة السائق', 'إجمالي سعر العميل', 'اسم المستلم', 'هاتف المستلم']) {
    N.ok(labels.includes(l), '٥) الرسالة فيها «' + l + '»');
  }
  N.ok(/^البوليصة محتاجة: /.test(e1.message_ar) && e1.message_ar.includes('هاتف المستلم'), '٦) رسالة عربية مفهومة مش اسم كود', e1.message_ar);
  N.ok(Array.isArray(e1.details) && e1.details.includes('parties.receiver.phone'), '٧) المفاتيح الخام متاحة للشاشة/اللوج', e1.details);

  // ٢) ناقص حقل واحد بس ⇒ رسالة بتقول الحقل ده بالظبط (مش الخطأ العام)
  const one = clone(GOOD); delete one.parties.receiver.phone;
  const e2 = grab(() => B.issue({ opCode: 'OP-EG-2', snapshot: one, isTest: false }, 'm'));
  N.ok(e2 && e2.missing.length === 1 && e2.missing[0].key === 'parties.receiver.phone', '٨) ناقص واحد ⇒ عنصر واحد بس', e2 && e2.missing);
  N.ok(e2 && e2.message_ar === 'البوليصة محتاجة: هاتف المستلم', '٩) الرسالة بتسمّي الحقل الوحيد', e2 && e2.message_ar);

  const two = clone(GOOD); delete two.truck.plate; delete two.money.client_total;
  const e3 = grab(() => B.issue({ opCode: 'OP-EG-3', snapshot: two, isTest: false }, 'm'));
  N.ok(e3 && e3.missing.map((x) => x.key).join(',') === 'truck.plate,money.client_total', '١٠) الناقص المتعدد بيترتب زي ما هو', e3 && e3.missing.map((x) => x.key));

  // ٣) رخصة تجريبية على بوليصة حقيقية: سبب واضح مختلف
  const tr = clone(GOOD); tr.truck.driver.license_no = 'TEST-1';
  const e4 = grab(() => B.issue({ opCode: 'OP-EG-4', snapshot: tr, isTest: false }, 'm'));
  N.ok(e4 && /رخصة/.test(e4.missing[0].label) && e4.missing[0].key === 'licence', '١١) الرخصة التجريبية ليها سببها الخاص', e4 && e4.missing[0]);
  let testOk = null;
  try { B.issue({ opCode: 'OP-EG-5', snapshot: tr, isTest: true }, 'm'); testOk = true; } catch (e) { testOk = false; }
  N.ok(testOk === true, '١٢) نفس الرخصة على بوليصة تجريبية مابتوقفش الإصدار');

  // ٤) لقطة كاملة ⇒ مفيش خطأ
  let ok = null;
  try { ok = B.issue({ opCode: 'OP-EG-6', snapshot: clone(GOOD), isTest: true }, 'm'); } catch (e) { ok = null; }
  N.ok(!!ok && ok.bol_no, '١٣) اللقطة الكاملة بتصدر عادي');

  // ٥) التدقيق بيسجل الأسامي مش الكود العام
  const row = db.prepare("SELECT detail FROM audit WHERE action='bol_issue_blocked' AND code='OP-EG-2' ORDER BY id DESC LIMIT 1").get();
  N.ok(!!row && /parties\.receiver\.phone/.test(row.detail) && /هاتف المستلم/.test(row.detail), '١٤) التدقيق فيه المفتاح والاسم العربي', row && row.detail);

  // ٦) المسار بيرد التفاصيل (مش رسالة عامة) — من الكود
  const SRC = N.read('bol.js');
  N.ok(/missing: e\.missing \|\| \[\]/.test(SRC) && /details: e\.details \|\| \[\]/.test(SRC), '١٥) مسار الإصدار بيرجّع missing/details في الرد');
  N.ok(/why: 'BOL_ROUTE_MISSING', missing: e\.missing/.test(SRC), '١٦) الإصدار التلقائي بيرجّع نفس التفاصيل');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
