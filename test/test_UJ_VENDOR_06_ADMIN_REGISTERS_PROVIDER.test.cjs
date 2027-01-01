'use strict';
// test_UJ_VENDOR_06_ADMIN_REGISTERS_PROVIDER — UJ-VENDOR-06 «التسجيل من الإدارة»
// عيبين اتصلحوا:
//  (أ) إنشاء مزود خدمة (كيان تجاري: سجل تجاري + بطاقة ضريبية) من الإدارة كان بيرجع 422 NID_REQUIRED
//      «الرقم القومي إجباري لكل شخص طبيعي» — والمزود مش شخص طبيعي، فالباب كان مقفول.
//  (ب) رسالة التصنيف كانت بتقول خيارين «عام» أو «فرد» والقايمة الحقيقية ٣ (عام · فرد · خدمة).
const H = require('./_evharness').boot('vendor06');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const aid = H.user('adm-v6', 'admin'); const ck = H.sess(aid);

  // ١) مزود خدمة شركة — من غير رقم قومي
  const r1 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مزود زيوت من الإدارة', type: 'مورد', phone: '01066600031', supplier_class: 'خدمة', provider_specialty: 'زيوت', status: 'نشط' } });
  ok(r1.status === 200, '١) إنشاء مزود خدمة من الإدارة بينجح (كان ٤٢٢ NID_REQUIRED)', { s: r1.status, j: r1.json });
  const p1 = H.db.prepare("SELECT * FROM parties WHERE phone='01066600031'").get();
  ok(p1 && p1.type === 'مورد' && p1.supplier_class === 'خدمة' && p1.provider_specialty === 'زيوت', '١) الطرف اتكتب بتصنيف «خدمة» وتخصصه', p1 && { t: p1.type, c: p1.supplier_class, p: p1.provider_specialty });

  // ٢) مورد نقل «عام» = شركة برضه
  const r2 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'شركة نقل من الإدارة', type: 'مورد', phone: '01066600032', supplier_class: 'عام', status: 'نشط' } });
  ok(r2.status === 200, '٢) مورد «عام» (شركة نقل) بيتفتح من غير رقم قومي', { s: r2.status, j: r2.json });

  // ٣) الفرد لسه محتاج رقم قومي — الحارس مااتكسرش
  const r3 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مالك فرد', type: 'مورد', phone: '01066600033', supplier_class: 'فرد', status: 'نشط' } });
  ok(r3.status === 422 && String((r3.json || {}).code || '') === 'NID_REQUIRED', '٣) مورد «فرد» من غير رقم قومي لسه مرفوض ٤٢٢', { s: r3.status, j: r3.json });

  // ٤) رسالة التصنيف بتذكر التلات خيارات
  const r4 = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مورد بلا تصنيف', type: 'مورد', phone: '01066600034', status: 'نشط' } });
  const msg = String((r4.json || {}).error || '');
  ok(r4.status === 400 && /خدمة/.test(msg), '٤) رسالة التصنيف بتذكر «خدمة» (كانت «عام» أو «فرد» بس)', { s: r4.status, msg });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
