'use strict';
// ============================================================================
// test/CONTACTS-MANAGEMENT.test.js
//   البند: «إدارة جهات الاتصال» — الحالة في الشيت «محتاج بناء»: مفيش كود ولا تيست.
//   المطلوب: دفتر جهات اتصال على حساب العميل (إضافة · تعديل · حذف · بحث · استيراد من الجهاز ·
//   تصدير JSON · دعوة من جهة الاتصال)، والملكية من الجلسة مش من جسم الطلب.
//   الدليل: الـAPI الحقيقي على السيرفر في-العملية + تركيب شاشة العميل في app.js.
//   node test/CONTACTS-MANAGEMENT.test.js
// ============================================================================
const N = require('./_named')('CONTACTS-MANAGEMENT');
const H = require('./_evharness').boot('contacts');

(async () => {
  H.ins('parties', { code: 'CL-CT1', name: 'شركة الأمل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-CT2', name: 'شركة النور', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.withTest(() => H.db.prepare('UPDATE parties SET is_test=0 WHERE code IN (?,?)').run('CL-CT1', 'CL-CT2'));
  H.user('ct_a', 'portal', { party: 'CL-CT1', perms: JSON.stringify({ owner: true }) });
  H.user('ct_b', 'portal', { party: 'CL-CT2', perms: JSON.stringify({ owner: true }) });
  H.D.bump();
  const A = H.sess(H.db.prepare("SELECT id FROM users WHERE username='ct_a'").get().id);
  const B = H.sess(H.db.prepare("SELECT id FROM users WHERE username='ct_b'").get().id);

  // ---- ١) الإضافة والتحقق ----
  let r = await H.call('POST', '/api/contacts', { cookie: A, body: { name: 'أحمد سمير', phone: '0100 123 4567', email: 'ahmed@example.com', note: 'مسؤول التحميل' } });
  N.ok(r.status === 200, '١) إضافة جهة اتصال ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const c1 = (r.json && r.json.contact) || {};
  N.ok(c1.id > 0 && c1.name === 'أحمد سمير', '١) رجعت بمعرّفها واسمها', JSON.stringify(c1).slice(0, 140));
  N.ok(c1.phone === '01001234567', '١) الرقم اتطبع (المسافات اتشالت)', c1.phone);
  r = await H.call('POST', '/api/contacts', { cookie: A, body: { name: 'أحمد تاني', phone: '01001234567' } });
  N.ok(r.status === 409 && /أحمد سمير/.test(String(r.body)), '١) نفس الرقم ⇒ ٤٠٩ والرسالة فيها اسم المحفوظ', r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('POST', '/api/contacts', { cookie: A, body: { name: 'رقم غلط', phone: '123' } });
  N.ok(r.status === 400 && /رقم غير صحيح/.test(String(r.body)), '١) رقم ناقص ⇒ ٤٠٠', r.status);
  r = await H.call('POST', '/api/contacts', { cookie: A, body: { name: 'أ', phone: '01009998888' } });
  N.ok(r.status === 400 && /اسم جهة الاتصال/.test(String(r.body)), '١) اسم حرف واحد ⇒ ٤٠٠', r.status);
  r = await H.call('POST', '/api/contacts', { cookie: A, body: { name: 'إيميل غلط', phone: '01009997777', email: 'not-an-email' } });
  N.ok(r.status === 400 && /الإيميل/.test(String(r.body)), '١) إيميل غلط ⇒ ٤٠٠', r.status);

  // ---- ٢) القايمة والعزل بين الأطراف ----
  r = await H.call('GET', '/api/contacts', { cookie: A });
  N.ok(r.status === 200 && ((r.json || {}).contacts || []).length === 1, '٢) القايمة فيها جهة واحدة', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(((r.json || {}).max || 0) >= 100, '٢) الرد فيه سقف الدفتر (الشاشة بتعرضه)', JSON.stringify(r.json && r.json.max));
  r = await H.call('GET', '/api/contacts', { cookie: B });
  N.ok(r.status === 200 && ((r.json || {}).contacts || []).length === 0, '٢) عميل تاني مابيشوفش دفتر الأول', r.status + ' ' + String(r.body).slice(0, 120));

  // ---- ٣) التعديل والحذف والحماية بين الأطراف ----
  r = await H.call('PUT', '/api/contacts/' + c1.id, { cookie: A, body: { name: 'أحمد سمير عبد الله', phone: '01001234567', email: 'ahmed2@example.com' } });
  N.ok(r.status === 200 && ((r.json || {}).contact || {}).name === 'أحمد سمير عبد الله', '٣) التعديل بيحفظ الاسم الجديد', r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('PUT', '/api/contacts/' + c1.id, { cookie: B, body: { name: 'محاولة' } });
  N.ok(r.status === 404, '٣) عميل تاني مايعدّلش جهة مش عنده (٤٠٤)', r.status);

  // ---- ٤) الاستيراد من الجهاز ----
  r = await H.call('POST', '/api/contacts/import', { cookie: A, body: { contacts: [{ name: 'منى فتحي', phone: '01112223344' }, { name: 'خالد', phone: '01005556666' }, { name: '', phone: '1' }, { name: 'منى تاني', phone: '01112223344' }] } });
  const imp = r.json || {};
  N.ok(r.status === 200 && imp.added === 2, '٤) الاستيراد ضاف ٢ صح', r.status + ' ' + JSON.stringify(imp).slice(0, 180));
  N.ok(imp.invalid && imp.invalid.length === 1, '٤) الصف الغلط اترفض بسببه', JSON.stringify(imp.invalid));
  N.ok(imp.skipped === 1, '٤) المكرر جوه نفس الدفعة اتخطى', JSON.stringify(imp.skipped));

  // ---- ٥) التصدير ----
  r = await H.call('GET', '/api/contacts/export', { cookie: A });
  const ex = r.json || {};
  N.ok(r.status === 200 && ex.count === 3 && Array.isArray(ex.contacts), '٥) التصدير بيرجّع الـ٣ جهات', r.status + ' ' + JSON.stringify({ count: ex.count }).slice(0, 80));
  N.ok((ex.contacts || []).every((c) => c.name && c.phone), '٥) كل صف في التصدير فيه اسم ورقم', JSON.stringify(ex.contacts && ex.contacts[0]));

  // ---- ٦) الدعوة من جهة الاتصال (نفس مسار الدعوات الموجود) ----
  r = await H.call('POST', '/api/invite-links', { cookie: A, body: { phone: '01001234567', name: 'أحمد سمير عبد الله', kind: 'client' } });
  N.ok(r.status === 200 && !!((r.json || {}).code), '٦) العميل بيعمل دعوة من جهة الاتصال (٢٠٠ + كود)', r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/contacts', { cookie: A });
  const withInvite = ((r.json || {}).contacts || []).find((c) => c.phone === '01001234567') || {};
  N.ok(!!withInvite.invite, '٦) القايمة بتعلّم الجهة اللي عليها دعوة سارية', JSON.stringify(withInvite).slice(0, 160));

  // ---- ٧) الحذف + التدقيق ----
  r = await H.call('DELETE', '/api/contacts/' + c1.id, { cookie: A });
  N.ok(r.status === 200, '٧) الحذف ٢٠٠', r.status);
  r = await H.call('GET', '/api/contacts', { cookie: A });
  N.ok(((r.json || {}).contacts || []).length === 2, '٧) الجهة اتشالت من الدفتر', r.status);
  const aud = H.D.withTest(() => H.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='contact_delete'").get().n);
  N.ok(aud >= 1, '٧) الحذف مسجّل في التدقيق', aud);

  // ---- ٨) حساب مش مربوط بطرف مابيفتحش دفتر ----
  H.user('ct_nop', 'portal', {});
  const NOP = H.sess(H.db.prepare("SELECT id FROM users WHERE username='ct_nop'").get().id);
  r = await H.call('GET', '/api/contacts', { cookie: NOP });
  N.ok(r.status === 403, '٨) حساب بلا طرف ⇒ ٤٠٣ برسالة مفهومة', r.status + ' ' + String(r.body).slice(0, 120));

  // ---- ٩) الشاشة في بوابة العميل ----
  const APP = N.read('public/app.js');
  N.ok(/async function portalContacts\(/.test(APP), '٩) شاشة جهات الاتصال موجودة في بوابة الويب', '');
  N.ok(/k === 'contacts' && hm\.kind === 'client'\) return await portalContacts\(\)/.test(APP), '٩) ومربوطة على #/contacts للعميل', '');
  N.ok(/جهات اتصالي/.test(APP), '٩) فيه مدخل للشاشة من شاشة الإحالة', '');

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', (e && e.message) || String(e)); N.done(); });
