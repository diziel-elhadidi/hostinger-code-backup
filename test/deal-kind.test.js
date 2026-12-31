'use strict';
// ============================================================================
// test/deal-kind.test.js — DEAL-KIND (نوع العملية: مباشر/باطن) — ٣١ ديسمبر ٢٠٢٦
//   قرار محمد: «مباشر/باطن» صفة للعملية مش لنوع الطرف. بتتحدد تلقائي من نوع العميل
//   (عميل ⇒ مباشر · وكيل/شركة نقل ⇒ باطن) وتقدر تتعدل على النقلة.
//   الفحص بيبني السلسلة كاملة في الهارنس (مكان → موظف → عميل → سائق → عربية → عرض → نقلة)
//   ويقرا deal_kind من القاعدة. مفيش أي بيانات برود.
//   التشغيل: node test/deal-kind.test.js
// ============================================================================
const H = require('./_evharness').boot('dealkind');
const j = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const code = (x) => j(x).code || (j(x).row && j(x).row.code) || (j(x).item && j(x).item.code) || '';
const err = (x) => x.status + ' ' + String(x.body || '').slice(0, 150);

(async () => {
  const admin = H.user('qa.dealkind', 'admin');
  const ck = H.sess(admin);
  // ممنوع الاعتماد الذاتي — المنشئ أدمن والمعتمد أدمن تاني (زي ما النظام بيفرض)
  const approver = H.user('qa.dealkind2', 'admin');
  const ck2 = H.sess(approver);
  const approve = (entity, c) => H.call('POST', '/api/approvals/' + entity + '/' + encodeURIComponent(c) + '/approve', { cookie: ck2, body: {} });

  // ١) مكانين بإحداثيات ووصف
  const p1 = await H.call('POST', '/api/places', { cookie: ck, body: { name: 'قاهرة ت', addr_desc: 'أمام مسجد التجربة بجوار المحطة', lat: 30.05, lng: 31.25 } });
  const p2 = await H.call('POST', '/api/places', { cookie: ck, body: { name: 'إسكندرية ت', addr_desc: 'خلف سوق التجربة على الناصية', lat: 31.2, lng: 29.95 } });
  H.ok(!!code(p1) && !!code(p2), '١) المكانين اتعملوا', err(p1) + ' | ' + err(p2));

  // ٢) موظف سيلز (المسؤول — بند ٣٨٥)
  const emp = await H.call('POST', '/api/employees', { cookie: ck, body: { name: 'سيلز ت', role: 'سيلز', scope: 'كل الأقسام', phone: '01000003101' } });
  const empCode = code(emp);
  H.ok(!!empCode, '٢) موظف السيلز اتعمل', err(emp));

  // ٣) عميل شركة + وكيل
  const cl = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'عميل شركة ت', type: 'عميل شركة', commercial_reg: 'CR-1', tax_no: '100200300', national_id: '29501011235101', phone: '01000008901', sales_emp: empCode } });
  const ag = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'وكيل ت', type: 'وكيل', commercial_reg: 'CR-2', tax_no: '100200301', national_id: '29501011235102', phone: '01000008902', sales_emp: empCode } });
  const ow = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك فرد ت', type: 'مالك فرد', owner_class: 'فرد', national_id: '29501011235104', phone: '01000008904' } });
  H.ok(!!code(cl) && !!code(ag) && !!code(ow), '٣) العميل والوكيل والمالك اتعملوا', err(cl) + ' | ' + err(ag) + ' | ' + err(ow));

  const pAp = [];
  for (const pc of [code(cl), code(ag), code(ow)]) pAp.push(await approve('parties', pc));
  H.ok(pAp.every((x) => x.status === 200), '٣ب) الأطراف الثلاثة اتعتمدوا (شرط اعتماد السائق/العربية/النقلة)', pAp.map(err).join(' | ') + ' :: ' + [code(cl), code(ag), code(ow)].map((c) => { const r = H.db.prepare('SELECT approval,approval_note FROM parties WHERE code=?').get(c) || {}; return c + '=' + r.approval + '/' + (r.approval_note || ''); }).join(' , '));

  // ٤) سائق + اعتماده من الإدارة
  const dr = await H.call('POST', '/api/drivers', { cookie: ck, body: { name: 'سائق ت', national_id: '29501011235103', phone: '01000008903', license_no: 'L1', license_exp: '2028-01-01', face_ref_approved: 'نعم', supplier: code(ag) } });
  const drCode = code(dr);
  H.ok(!!drCode, '٤) السائق اتعمل', err(dr));
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n').toString('base64');
  // بوابة الإسناد (assigngate): صورة وجه مرفوعة ومعتمدة + بطاقة/سجل تجاري + تأمين للسائق قبل أول نقلة
  for (const kd of ['صورة', 'بطاقة / سجل تجاري', 'تأمين']) {
    const a = await H.call('POST', '/api/attachments', { cookie: ck, body: { entity: 'drivers', code: drCode, kind: kd, name: 'drv-' + kd.length + '.pdf', data: PDF, reason: 'توثيق السائق للفحص', source: 'camera' } });
    const id = j(a).id;
    if (a.status === 200 && id) await H.call('POST', '/api/docscore/approve', { cookie: ck2, body: { entity: 'drivers', code: drCode, kind: kd, attachment_id: id } });
  }
  const ap = await approve('drivers', drCode);
  const drRow = drCode ? H.db.prepare('SELECT approval FROM drivers WHERE code=?').get(drCode) : null;
  H.ok(ap.status === 200 && drRow && drRow.approval === 'معتمد', '٥) السائق اتعتمد من أدمن تاني', err(ap) + ' ' + JSON.stringify(drRow));

  // ٥) عربية بمواصفات
  const tr = await H.call('POST', '/api/trucks', { cookie: ck, body: { head_plate: 'ط ب ج 4321', type: 'جامبو', body_type: 'تريلا ستارة', head_exp: '2027-06-01', insurance_exp: '2027-06-01', owner1: code(ow), tons: 25, payload_allowed: 25 } });
  const trCode = code(tr);
  H.ok(!!trCode, '٦) العربية اتعملت', err(tr));
  // بوابة توثيق العربية (٧٠٪): التأمين والرخصة من الحقول = ٥٥٪، والباقي إثبات الملكية (١٥٪)
    const att = await H.call('POST', '/api/attachments', { cookie: ck, body: { entity: 'trucks', code: trCode, kind: 'إثبات ملكية', name: 'ownership.pdf', data: PDF, reason: 'توثيق العربية للفحص' } });
  H.ok(att.status === 200, '٦ب) إثبات ملكية العربية اترفع (بوابة التوثيق)', err(att));
  const attId = j(att).id;
  // باقي مستندات الشاحنة المطلوبة للاعتماد (رخصة عربية · تأمين · صورة أمامية)
  for (const kd of ['رخصة عربية', 'التأمين', 'صورة العربية — أمامي']) {
    const a2 = await H.call('POST', '/api/attachments', { cookie: ck, body: { entity: 'trucks', code: trCode, kind: kd, name: 'doc-' + kd.length + '.pdf', data: PDF, reason: 'توثيق العربية للفحص', source: 'camera' } });
    const id2 = j(a2).id;
    if (a2.status === 200 && id2) await H.call('POST', '/api/docscore/approve', { cookie: ck2, body: { entity: 'trucks', code: trCode, kind: kd, attachment_id: id2 } });
  }
  const attAp = attId ? await H.call('POST', '/api/docscore/approve', { cookie: ck2, body: { entity: 'trucks', code: trCode, kind: 'إثبات ملكية', attachment_id: attId } }) : { status: 0, body: 'مفيش رقم مرفق' };
  H.ok(attAp.status === 200, '٦ج) المستند اتعمد (بيتحسب في نسبة التوثيق بعد الاعتماد)', err(attAp));
  const trAp = await approve('trucks', trCode);
  H.ok(trAp.status === 200, '٦د) العربية اتعمدت من أدمن تاني', err(trAp));

  // ٦) عرضين متفق عليهم: واحد لعميل شركة (مباشر) وواحد لوكيل (باطن)
  const mkOffer = async (client) => {
    const o = await H.call('POST', '/api/offers', { cookie: ck, body: { date: '2026-12-31', status: 'مسودة', client, from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 10, cargo: 'بضاعة', unit: 'طن', weigh_tol: 0.05, deliver_by: '2026-12-31', unit_price: 5000 } });
    if (!code(o)) return o;
    const a = await approve('offers', code(o));
    if (a.status !== 200) return a;
    const pa = await H.call('POST', '/api/offers/' + encodeURIComponent(code(o)) + '/price-approve', { cookie: ck2, body: {} });
    if (pa.status !== 200) return pa;
    const up = await H.call('PUT', '/api/offers/' + encodeURIComponent(code(o)), { cookie: ck2, body: { status: 'تم الاتفاق' } });
    return up.status === 200 ? o : up;
  };
  const o1 = await mkOffer(code(cl)), o2 = await mkOffer(code(ag));
  H.ok(!!code(o1) && !!code(o2), '٧) العرضين اتعملوا واتعتمدوا وبقوا «تم الاتفاق»', err(o1) + ' | ' + err(o2));

  // ٧) نقلتين + قراءة deal_kind من القاعدة
  const mkOp = (offer) => H.call('POST', '/api/operations', { cookie: ck, body: { start_date: '2026-12-31', from_place_id: code(p1), to_place_id: code(p2), offer, driver: drCode, truck: trCode } });
  const op1 = await mkOp(code(o1)), op2 = await mkOp(code(o2));
  H.ok(!!code(op1), '٨) النقلة الأولى (عميل شركة) اتعملت', err(op1));
  H.ok(!!code(op2), '٩) النقلة التانية (وكيل) اتعملت', err(op2));
  const r1 = code(op1) ? H.db.prepare('SELECT deal_kind FROM operations WHERE code=?').get(code(op1)) : null;
  const r2 = code(op2) ? H.db.prepare('SELECT deal_kind FROM operations WHERE code=?').get(code(op2)) : null;
  H.ok(!!r1 && r1.deal_kind === 'مباشر', '١٠) عميل شركة ⇒ نوع العملية «مباشر»', r1 ? JSON.stringify(r1) : 'مفيش صف');
  H.ok(!!r2 && r2.deal_kind === 'باطن', '١١) وكيل ⇒ نوع العملية «باطن»', r2 ? JSON.stringify(r2) : 'مفيش صف');

  // ٨) قابل للتعديل: النقلة اللي جاية من عميل شركة نقدر نخليها باطن
  const ed = await H.call('PUT', '/api/operations/' + encodeURIComponent(code(op1)), { cookie: ck2, body: { deal_kind: 'باطن' } });
  const r1b = code(op1) ? H.db.prepare('SELECT deal_kind FROM operations WHERE code=?').get(code(op1)) : null;
  H.ok(ed.status === 200 && r1b && r1b.deal_kind === 'باطن', '١٢) نوع العملية قابل للتعديل على النقلة', err(ed) + ' ' + JSON.stringify(r1b));

  H.done('DEAL-KIND');
})().catch((e) => { console.error(e); process.exit(1); });
