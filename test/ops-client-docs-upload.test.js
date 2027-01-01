'use strict';
// ============================================================================
// test/ops-client-docs-upload.test.js
//   البند: «شاشة الأوبس لرفع مستندات ديزل على العميل» — الحالة في الشيت «محتاج بناء»:
//   مفيش تيست ولا سطر كود. الاتجاه المطلوب عكس party-docs: التشغيل بيرفع ورق **من ديزل للعميل**
//   (عقد · فاتورة · إشعار دائن · كشف حساب · بوليصة · تصريح · شهادة تأمين · مستند آخر)،
//   والملف بيظهر في «مستنداتي» عند العميل بعلامة إنه من الشركة، والعميل مابيرفعش من المسار ده.
//   الدليل: الـAPI الحقيقي على السيرفر في-العملية (رفع · قايمة · تنزيل · حذف · حدود وصلاحيات).
//   node test/ops-client-docs-upload.test.js
// ============================================================================
const N = require('./_named')('شاشة الأوبس لرفع مستندات ديزل على العميل');
const H = require('./_evharness').boot('opsclientdocs');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const b64 = (buf) => buf.toString('base64');

(async () => {
  // طرفين: عميل أ وعميل ب — عشان نتأكد إن التنزيل مقفول على صاحب المستند
  H.ins('parties', { code: 'CL-CD1', name: 'شركة النيل للنقل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('parties', { code: 'CL-CD2', name: 'مؤسسة الدلتا', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.withTest(() => H.db.prepare('UPDATE parties SET is_test=0 WHERE code IN (?,?)').run('CL-CD1', 'CL-CD2'));
  H.user('cd_ops', 'operations', {});
  H.user('cd_client', 'portal', { party: 'CL-CD1', perms: JSON.stringify({ owner: true }) });
  H.user('cd_other', 'portal', { party: 'CL-CD2', perms: JSON.stringify({ owner: true }) });
  H.D.bump();

  const ops = H.sess(H.db.prepare("SELECT id FROM users WHERE username='cd_ops'").get().id);
  const cli = H.sess(H.db.prepare("SELECT id FROM users WHERE username='cd_client'").get().id);
  const oth = H.sess(H.db.prepare("SELECT id FROM users WHERE username='cd_other'").get().id);

  // ---- ١) بحث الأطراف لاختيار العميل ----
  let r = await H.call('GET', '/api/client-docs/parties?q=' + encodeURIComponent('النيل'), { cookie: ops });
  N.ok(r.status === 200, '١) بحث الأطراف بيرجع ٢٠٠ للتشغيل', r.status + ' ' + String(r.body).slice(0, 120));
  const found = (r.json && r.json.parties) || [];
  N.ok(found.some((p) => p.code === 'CL-CD1'), '١) البحث بالاسم بيلاقي العميل', JSON.stringify(found).slice(0, 160));
  r = await H.call('GET', '/api/client-docs/parties?q=' + encodeURIComponent('النيل'), { cookie: cli });
  N.ok(r.status === 403, '١) العميل نفسه مالوش وصول لبحث الأطراف (٤٠٣)', r.status);

  // ---- ٢) الرفع من التشغيل ----
  const up = await H.call('POST', '/api/client-docs', { cookie: ops, body: { party: 'CL-CD1', kind: 'عقد موقّع', name: 'عقد-النيل-2026.pdf', data: b64(PDF), expiry: '2027-12-31', note: 'نسخة موقعة من الطرفين' } });
  N.ok(up.status === 200, '٢) رفع عقد على العميل ٢٠٠', up.status + ' ' + String(up.body).slice(0, 160));
  const doc = (up.json && up.json.doc) || {};
  N.ok(doc.id > 0 && doc.kind === 'عقد موقّع', '٢) المستند رجع بمعرّفه ونوعه', JSON.stringify(doc).slice(0, 160));
  N.ok(doc.from_company === true, '٢) المستند معلَّم إنه من الشركة', JSON.stringify(doc.from_company));
  N.ok(doc.by === 'cd_ops', '٢) مسجّل مين رفعه', String(doc.by));

  // ---- ٣) القايمة عند التشغيل ----
  r = await H.call('GET', '/api/client-docs?party=CL-CD1', { cookie: ops });
  const list = (r.json && r.json.docs) || [];
  N.ok(r.status === 200 && list.length === 1, '٣) قايمة مستندات ديزل على العميل فيها المستند', r.status + ' ' + JSON.stringify(list).slice(0, 160));
  const kinds = (r.json && r.json.kinds) || [];
  N.ok(kinds.length >= 8 && kinds.indexOf('إشعار دائن') >= 0 && kinds.indexOf('كشف حساب') >= 0, '٣) أنواع مستندات ديزل كاملة في الرد', JSON.stringify(kinds));
  N.ok(((r.json && r.json.party) || {}).name === 'شركة النيل للنقل', '٣) الرد فيه اسم العميل (الشاشة بتعرضه)', JSON.stringify(r.json && r.json.party));

  // ---- ٤) المستند بيظهر للعميل في «مستنداتي» بعلامة من الشركة ----
  r = await H.call('GET', '/api/party-docs', { cookie: cli });
  N.ok(r.status === 200, '٤) العميل بيفتح مستنداته ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const mine = (r.json && r.json.docs) || [];
  const hit = mine.find((d) => d.id === doc.id);
  N.ok(!!hit, '٤) مستند الشركة ظاهر في قايمة العميل', JSON.stringify(mine).slice(0, 200));
  N.ok(hit && hit.from_company === true, '٤) ومعاه علامة إنه من ديزل (مش من رفعه)', JSON.stringify(hit && hit.from_company));
  N.ok(hit && hit.state === 'معتمد', '٤) وحالته «معتمد» — مش مستني اعتماد', JSON.stringify(hit && hit.state));
  const ck = (r.json && r.json.company_kinds) || [];
  N.ok(ck.indexOf('فاتورة') >= 0 && ck.indexOf('بوليصة') >= 0, '٤) العميل شايف أنواع مستندات الشركة', JSON.stringify(ck));

  // ---- ٥) العميل مابيرفعش من مسار الشركة ----
  const cliUp = await H.call('POST', '/api/client-docs', { cookie: cli, body: { party: 'CL-CD1', kind: 'فاتورة', name: 'x.pdf', data: b64(PDF) } });
  N.ok(cliUp.status === 403, '٥) العميل ممنوع يرفع من مسار ديزل (٤٠٣)', cliUp.status + ' ' + String(cliUp.body).slice(0, 100));

  // ---- ٦) التنزيل: صاحب المستند بس + التشغيل ----
  r = await H.call('GET', '/api/client-docs/' + doc.id + '/file', { cookie: cli });
  N.ok(r.status === 200 && /%PDF-/.test(String(r.body).slice(0, 10)), '٦) العميل بينزّل مستنده ٢٠٠ وبايتاته PDF', r.status + ' ' + String(r.body).slice(0, 20));
  r = await H.call('GET', '/api/client-docs/' + doc.id + '/file', { cookie: oth });
  N.ok(r.status === 403, '٦) عميل تاني مايقدرش ينزّله (٤٠٣)', r.status);
  r = await H.call('GET', '/api/client-docs/' + doc.id + '/file', { cookie: ops });
  N.ok(r.status === 200, '٦) التشغيل بينزّله', r.status);

  // ---- ٧) الحدود: نوع غلط · ملف كبير · طرف مش موجود ----
  r = await H.call('POST', '/api/client-docs', { cookie: ops, body: { party: 'CL-CD1', kind: 'حاجة مش من القايمة', name: 'a.pdf', data: b64(PDF) } });
  N.ok(r.status === 400 && /نوع المستند/.test(String(r.body)), '٧) نوع مستند غير معروف ⇒ ٤٠٠ برسالة', r.status + ' ' + String(r.body).slice(0, 120));
  const big = Buffer.alloc(8 * 1024 * 1024 + 10, 1);
  r = await H.call('POST', '/api/client-docs', { cookie: ops, body: { party: 'CL-CD1', kind: 'فاتورة', name: 'big.pdf', data: b64(big) } });
  N.ok(r.status === 400 && /٨ ميجابايت/.test(String(r.body)), '٧) ملف أكبر من ٨ ميجا ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  r = await H.call('POST', '/api/client-docs', { cookie: ops, body: { party: 'CL-NOPE', kind: 'فاتورة', name: 'a.pdf', data: b64(PDF) } });
  N.ok(r.status === 404, '٧) طرف مش موجود ⇒ ٤٠٤', r.status);

  // ---- ٨) الحذف بيتسجل في التدقيق ----
  r = await H.call('DELETE', '/api/client-docs/' + doc.id, { cookie: ops });
  N.ok(r.status === 200, '٨) حذف مستند غلط ٢٠٠', r.status + ' ' + String(r.body).slice(0, 100));
  r = await H.call('GET', '/api/client-docs?party=CL-CD1', { cookie: ops });
  N.ok(((r.json && r.json.docs) || []).length === 0, '٨) المستند اتشال من القايمة', String(r.body).slice(0, 120));
  const aud = H.D.withTest(() => H.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='client_doc_delete'").get().n);
  N.ok(aud >= 1, '٨) الحذف مسجّل في التدقيق', aud);

  // ---- ٩) الشاشة مركّبة في بوابة الويب ----
  const APP = N.read('public/app.js'), HTML = N.read('public/index.html'), PAGE = N.read('public/clientdocs.js');
  N.ok(/pageClientDocs/.test(PAGE), '٩) ملف الشاشة موجود', PAGE.length);
  N.ok(/clientdocs\.js/.test(HTML), '٩) الشاشة محمّلة في index.html', '');
  N.ok(/k === 'clientdocs'/.test(APP), '٩) الشاشة مربوطة في راوتر اللوحة', '');
  N.ok(/'clientdocs'/.test(APP) && /clientdocs/.test(APP), '٩) الشاشة في قايمة التنقل', '');
  N.ok(/رفع مستند ديزل على العميل/.test(PAGE) || /مستندات ديزل على العميل/.test(PAGE), '٩) عنوان الشاشة مكتوب جوه الملف', '');

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', (e && e.message) || String(e)); N.done(); });
