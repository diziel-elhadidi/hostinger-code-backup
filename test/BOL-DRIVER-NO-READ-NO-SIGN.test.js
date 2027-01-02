'use strict';
// ============================================================================
// test/BOL-DRIVER-NO-READ-NO-SIGN.test.js — البند: BOL-DRIVER-NO-READ-NO-SIGN
//   «السواق مالوش أي قراءة للبوليصة ومفيش بلوك توقيع للسواق على المستند»
//   المطلوب: السواق يقرأ بوليصته (بنسخته، من غير أسعار العميل) ويوقّع عليها.
//   node test/BOL-DRIVER-NO-READ-NO-SIGN.test.js
// ============================================================================
const N = require('./_named')('BOL-DRIVER-NO-READ-NO-SIGN');
const D = N.boot();
const B = N.req('bol');

try {
  const SRC = N.read('driver.js');

  // ١) مسارات السواق التلاتة موجودة في تطبيق السائق
  N.ok(/p\[1\] === 'bol' && method === 'GET' && p\[2\] !== 'print'/.test(SRC), '١) مسار قراءة البوليصة للسواق موجود');
  N.ok(/p\[1\] === 'bol' && p\[2\] === 'print'/.test(SRC), '٢) مسار طباعة نسخة السواق موجود');
  N.ok(/p\[1\] === 'bol' && p\[2\] === 'sign' && method === 'POST'/.test(SRC), '٣) مسار توقيع السواق على البوليصة موجود');
  N.ok(/role: 'driver', signerName: nm, method: 'تطبيق السواق'/.test(SRC), '٤) التوقيع بيتسجل بدور driver ومن تطبيق السواق');

  // ٢) القراءة محصورة على بوليصة نقلته (مش أي بوليصة)
  const readBlock = SRC.slice(SRC.indexOf("p[1] === 'bol' && method === 'GET'"), SRC.indexOf("p[1] === 'bol' && p[2] === 'print'"));
  N.ok(/ops\.find\(/.test(readBlock), '٥) القراءة بتتحقق إن النقلة ضمن نقلات السواق');

  // ٣) نسخة السائق بتطبع ومابتفضحش أسعار العميل
  const bol = B.issue({ opCode: 'OP-DRV-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'الغردقة' }, cargo: { desc: 'سيراميك', tons: 18 }, truck: { plate: 'ABC-123' }, money: { client_total: 98765, supplier_total: 11111 } }, isTest: true }, 'mohamed');
  const full = B.get(bol.id);
  let html = '';
  try { html = B.printHtml(full, 'driver', { gate: false }) || ''; } catch (e) { html = ''; }
  N.ok(html.length > 500, '٦) نسخة السائق بتتطبع فعلًا', 'طول المخرج: ' + html.length);
  // BOL-DRIVER-NO-READ-NO-SIGN (٢ يناير ٢٠٢٧): الفحص كان بيدوّر على «DZL-2026-» حرفيًا — والسنة اتغيّرت
  //   فبقى أحمر والرقم مطبوع عادي (DZL-2027-000001). بقى بيقارن برقم البوليصة نفسه + شكله، وضابط سالب
  //   ببوليصة تانية: رقمها مش بيظهر على النسخة دي.
  N.ok(/^DZL-\d{4}-\d{6}$/.test(String(full.bol_no || '')) && html.includes(full.bol_no), '٧) رقم البوليصة ظاهر على نسخة السائق', String(full.bol_no));
  const bol2 = B.issue({ opCode: 'OP-DRV-2', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'خشب', tons: 10 }, truck: { plate: 'XYZ-9' }, money: { client_total: 111 } }, isTest: true }, 'm');
  N.ok(!html.includes(String(bol2.bol_no || '')) && !!bol2.bol_no, '٧ب) ضابط سالب: رقم بوليصة تانية مش بيظهر على النسخة', String(bol2.bol_no));
  N.ok(!html.includes('98765') && !html.includes('98,765'), '٨) إجمالي العميل مش ظاهر على نسخة السائق');
  N.ok(html.includes('نسخة السائق') || html.includes('السائق'), '٩) النسخة معلّمة إنها نسخة السائق');

  // ٤) التوقيع: بيتسجل على الإصدار الحالي، ومابيتكررش
  const signed = B.sign(bol.id, { role: 'driver', signerName: 'سيد السواق', method: 'تطبيق السواق' }, 'driver.sayed');
  const sig = (signed.signatures || []).find((z) => z.role === 'driver');
  N.ok(!!sig && sig.signer_name === 'سيد السواق' && sig.method === 'تطبيق السواق', '١٠) توقيع السواق متسجل باسمه وطريقته');
  N.ok(sig && sig.version === 1, '١١) التوقيع مربوط بالإصدار اللي وقّع عليه');
  const again = B.sign(bol.id, { role: 'driver', signerName: 'سيد السواق', method: 'تطبيق السواق' }, 'driver.sayed');
  N.ok((again.signatures || []).filter((z) => z.role === 'driver').length === 1, '١٢) توقيع السواق مايتكررش على نفس الإصدار');

  // ٥) بعد التعديل (إصدار جديد) التوقيع القديم يفضل على إصداره
  const v2 = B.bumpVersion(bol.id, { snapshot: { route: {}, cargo: { desc: 'سيراميك', tons: 19 }, money: { client_total: 98765 } }, changeNote: 'تعديل حمولة' }, 'ops');
  const oldSig = (v2.signatures || []).find((z) => z.role === 'driver' && z.version === 1);
  N.ok(!!oldSig, '١٣) توقيع الإصدار القديم لسه متسجل على v1');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
