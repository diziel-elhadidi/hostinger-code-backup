// قرار محمد ٣١ ديسمبر ٢٠٢٦ (تليجرام 319420724): «وافق وفيه تحقيق شخصية زودو».
// بوابة أول طلب للعميل الشركة بتطلب تلاتة: السجل التجاري + البطاقة الضريبية + تحقيق الشخصية (الرقم القومي).
// المصدر الواحد للقايمة هو idverify.requirements — reqquote بيقرا منه، فالتغيير في مكان واحد.
const H = require('./_evharness').boot('firstreq3');
const path = require('node:path'), assert = require('assert');

(async () => {
  const IV = require(path.join(__dirname, '..', 'idverify'));
  const RQ = require(path.join(__dirname, '..', 'reqquote'));

  // ١) القايمة نفسها
  const comp = IV.requirements('client', 'شركة');
  assert.deepStrictEqual(comp.slice().sort(), [IV.CR, IV.TAX, IV.NID].sort(), 'الشركة: سجل + ضريبية + رقم قومي — الفعلي ' + JSON.stringify(comp));
  assert.deepStrictEqual(IV.requirements('client', 'فرد'), [IV.NID], 'الفرد: الرقم القومي بس (تحقيق الشخصية أصلًا)');
  assert.ok(comp.includes(IV.NID), 'تحقيق الشخصية داخل في المطلوب');

  // ٢) على عميل حقيقي: سجل + ضريبية بس ⇒ لسه ناقص (تحقيق الشخصية)
  H.ins('parties', { code: 'CL-3D', type: 'عميل', name: 'شركة ثلاث أوراق', client_class: 'شركة', active: 1, status: 'نشط' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-3D', kind: IV.CR, name: IV.CR, review: 'معتمد', stored: 'test' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-3D', kind: IV.TAX, name: IV.TAX, review: 'معتمد', stored: 'test' });
  H.D.bump();
  let d = RQ.clientDocs('CL-3D');
  assert.strictEqual(d.ok, false, 'سجل + ضريبية بس مش كفاية');
  assert.ok(d.missing.includes(IV.NID), 'الناقص بيتقال بالاسم: ' + JSON.stringify(d.missing));

  // ٣) لما التلاتة موجودين ⇒ البوابة تعدي
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-3D', kind: IV.NID, name: IV.NID, review: 'معتمد', stored: 'test' });
  H.D.bump();
  d = RQ.clientDocs('CL-3D');
  assert.strictEqual(d.ok, true, 'بالتلاتة البوابة بتعدي — ' + JSON.stringify(d));

  // ٤) فرد: الرقم القومي لوحده كفاية
  H.ins('parties', { code: 'CL-3P', type: 'عميل', name: 'فرد', client_class: 'فرد', active: 1, status: 'نشط' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-3P', kind: IV.NID, name: IV.NID, review: 'معتمد', stored: 'test' });
  H.D.bump();
  assert.strictEqual(RQ.clientDocs('CL-3P').ok, true, 'الفرد ببطاقة الرقم القومي بس');

  console.log('FIRST-REQUEST-3DOCS PASS ' + JSON.stringify({ company: comp, person: IV.requirements('client', 'فرد'), missing_identity_blocks: true }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
