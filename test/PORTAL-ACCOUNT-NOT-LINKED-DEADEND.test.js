'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند PORTAL-ACCOUNT-NOT-LINKED-DEADEND:
// حساب مسجّل دخول على بوابة العميل من غير ربط بطرف كان بيشوف شاشة فاضية ورسالة «حسابك مش مربوط بطرف (SU-001)»
// مكررة، ومفيش أي مسار يربطه. المطلوب: مسار طلب ربط حقيقي + شاشة تقول للعميل إيه اللي حاصل.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('PORTAL-ACCOUNT-NOT-LINKED-DEADEND');
const H = require('./_evharness').boot('linkreq');
(async () => {
  const uid = H.user('link.portal', 'portal', { party: '' });
  const ck = H.sess(uid);

  // ١) الحساب فعلاً «مش مربوط»: مسار الطرف بيرفض بكود NO_PARTY (مش 404 «مش موجود»)
  const home = await H.call('GET', '/api/portal/home', { cookie: ck });
  N.ok(home.status === 409 || home.status === 403, '١) حساب بلا طرف بيترفض بكود واضح (مش 404)', home.status + ' ' + String(home.body).slice(0, 120));

  // ٢) شاشة الحالة: بتقول إنه مش مربوط، ومفيش طلب لسه
  const g0 = await H.call('GET', '/api/portal/link-request', { cookie: ck });
  N.ok(g0.status === 200 && g0.json && g0.json.linked === false, '٢) GET link-request بيرجّع linked=false', g0.status + ' ' + String(g0.body).slice(0, 120));
  N.ok(g0.json && g0.json.request === null, '٣) مفيش طلب قديم قبل ما يبعت');

  // ٤) طلب ربط بكود الشركة
  const p1 = await H.call('POST', '/api/portal/link-request', { cookie: ck, body: { party_code: 'CD-001', note: 'شركة النور للنقل' } });
  N.ok(p1.status === 200, '٤) إرسال طلب الربط بينجح', p1.status + ' ' + String(p1.body).slice(0, 160));
  N.ok(p1.json && p1.json.request && p1.json.request.status === 'بانتظار الربط', '٥) الطلب حالته «بانتظار الربط»', JSON.stringify(p1.json && p1.json.request));
  const rows = H.db.prepare('SELECT * FROM party_link_requests WHERE user_id=?').all(uid);
  N.ok(rows.length === 1, '٦) الطلب متسجل في الجدول مرة واحدة', rows.length);
  N.ok(rows[0] && rows[0].party_code === 'CD-001' && String(rows[0].note || '').indexOf('النور') >= 0, '٧) الكود والملاحظة اتسجلوا زي ما كتبهم', JSON.stringify(rows[0] || {}));

  // ٨) إعادة الإرسال بتحدّث نفس الطلب — مش بتعمل طلبات مكررة
  const p2 = await H.call('POST', '/api/portal/link-request', { cookie: ck, body: { phone: '01001119501', note: 'نفس الشركة — رقم إضافي' } });
  N.ok(p2.status === 200, '٨) إعادة الإرسال بينجح', p2.status);
  const rows2 = H.db.prepare('SELECT * FROM party_link_requests WHERE user_id=?').all(uid);
  N.ok(rows2.length === 1, '٩) لسه طلب واحد (تحديث مش تكرار)', rows2.length);
  N.ok(rows2[0] && rows2[0].party_code === 'CD-001' && rows2[0].phone === '01001119501', '١٠) الحقول القديمة محفوظة والجديدة اتضافت', JSON.stringify(rows2[0] || {}));

  // ١١) طلب فاضي بيترفض
  const empty = await H.call('POST', '/api/portal/link-request', { cookie: ck, body: { party_code: ' ', note: '' } });
  N.ok(empty.status === 400, '١١) طلب فاضي من غير أي بيانات بيترفض', empty.status);

  // ١٢) حساب مربوط بالفعل مش محتاج الطلب
  const uid2 = H.user('link.linked', 'portal', { party: 'CD-777' });
  const ck2 = H.sess(uid2);
  const p3 = await H.call('POST', '/api/portal/link-request', { cookie: ck2, body: { party_code: 'CD-777' } });
  N.ok(p3.status === 400, '١٢) حساب مربوط بالفعل بيترفض طلبه', p3.status + ' ' + String(p3.body).slice(0, 100));
  const g3 = await H.call('GET', '/api/portal/link-request', { cookie: ck2 });
  N.ok(g3.json && g3.json.linked === true, '١٣) GET بيقول linked=true للحساب المربوط');

  // ١٤) الشاشة موجودة ومربوطة في المسار — مش رسالة مكررة على شاشة فاضية
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  N.ok(/async function portalLinkScreen\(/.test(app), '١٤) [بنيوي] فيه شاشة portalLinkScreen');
  N.ok(/if \(!m\.user\.party\) \{ assistRemove\(\); return portalLinkScreen\(\); \}/.test(app), '١٥) [بنيوي] الحساب اللي بلا طرف بيروح على شاشة الربط بدل البوابة الفاضية');
  N.ok(/api\('portal\/link-request', \{ method: 'POST'/.test(app), '١٦) [بنيوي] الشاشة بتبعت الطلب للمسار الحقيقي');
  N.ok(/طلب الربط وصل — مستني التشغيل/.test(app), '١٧) [بنيوي] بعد الإرسال بتقول للعميل إن الطلب وصل ومستني التشغيل');
  N.ok(/كلّمنا على واتساب/.test(app), '١٨) [بنيوي] فيه طريق تواصل مباشر (واتساب) جانب الطلب');
  N.done();
})();
