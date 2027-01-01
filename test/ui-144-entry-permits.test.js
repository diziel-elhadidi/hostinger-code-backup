'use strict';
// test/ui-144-entry-permits.test.js — UI-144 (جزء تصاريح الدخول): تصاريح الدخول من بوابة الويب.
//   الفحص سلوكي: بينادي المسارات الحقيقية على السيرفر ويتأكد إيه اللي بيرد وإيه اللي بيتسجل،
//   وبعدها يتأكد إن بوابة الويب مربوطة بنفس المسارات (نداء + مسار + مفتاح) — مش وجود نص.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('UI-144');
const H = require('./_evharness').boot('ui144-permits');

(async () => {
  H.ins('parties', { code: 'CL-EP', name: 'عميل تصاريح', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.ins('parties', { code: 'CL-EP2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  // العميل على النقلة بييجي من عرض السعر (offers.client) — operations مالهاش عمود client
  H.ins('offers', { code: 'OFF-EP-1', client: 'CL-EP', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('offers', { code: 'OFF-EP-2', client: 'CL-EP2', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('drivers', { code: 'DR-EP', name: 'سواق تصريح', status: 'نشط', license_exp: '2027-12-31', national_id: '12345678901234', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-EP', plate: 'EP-123', status: 'نشط', head_exp: '2027-12-31', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-EP-1', offer: 'OFF-EP-1', status: 'جاري التنفيذ', approval: 'معتمد', driver: 'DR-EP', truck: 'TR-EP' });
  H.ins('operations', { code: 'OP-EP-2', offer: 'OFF-EP-2', status: 'جاري التنفيذ', approval: 'معتمد' });
  H.D.bump && H.D.bump();

  const ck = H.sess(H.user('ep_client', 'portal', { party: 'CL-EP', perms: JSON.stringify({ owner: true }) }));

  const list0 = await H.call('GET', '/api/portal/entry-permits', { cookie: ck });
  N.ok(list0.status === 200 && list0.json && Array.isArray(list0.json.permits), 'GET portal/entry-permits بيرد 200 بقايمة وحالات', list0.status + ' ' + list0.body.slice(0, 160));
  N.ok(!!(list0.json && Array.isArray(list0.json.statuses) && list0.json.statuses.length), 'الرد فيه الحالات بلغتها العربية من السيرفر (مش من الواجهة)');

  const foreign = await H.call('POST', '/api/portal/entry-permits', { cookie: ck, body: { op_code: 'OP-EP-2', site_name: 'مصنع' } });
  N.ok(foreign.status === 400, 'تصريح على نقلة مش بتاعته بيترفض', foreign.status + ' ' + foreign.body.slice(0, 160));

  const issue = await H.call('POST', '/api/portal/entry-permits', { cookie: ck, body: { op_code: 'OP-EP-1', site_name: 'مصنع العاشر' } });
  const code = issue.json && (issue.json.code || (issue.json.permit && issue.json.permit.code));
  N.ok(issue.status === 200 && /^EP-\d{4}-\d{4}$/.test(String(code)), 'إصدار تصريح على نقلته بيرد بكود EP- في permit', issue.status + ' ' + issue.body.slice(0, 200));

  const list1 = await H.call('GET', '/api/portal/entry-permits', { cookie: ck });
  const mine = ((list1.json && list1.json.permits) || []).find((p) => p.code === code);
  N.ok(!!mine, 'التصريح الجديد ظاهر في قايمة صاحبه');
  N.ok(mine && String(mine.op_code) === 'OP-EP-1', 'التصريح متسجل على النقلة الصح', mine && mine.op_code);
  N.ok(mine && String(mine.site_name) === 'مصنع العاشر', 'جهة التحميل اتسجلت زي ما اتبعتت', mine && mine.site_name);

  const cancel = await H.call('POST', '/api/portal/entry-permits/' + encodeURIComponent(code) + '/cancel', { cookie: ck, body: { reason: 'تغيير موعد التحميل' } });
  N.ok(cancel.status === 200 && String((cancel.json && (cancel.json.status || (cancel.json.permit && cancel.json.permit.status))) || '') === 'cancelled', 'الإلغاء بيرد بحالة cancelled', cancel.status + ' ' + cancel.body.slice(0, 160));

  const list2 = await H.call('GET', '/api/portal/entry-permits', { cookie: ck });
  const after = ((list2.json && list2.json.permits) || []).find((p) => p.code === code);
  N.ok(after && String(after.status) === 'cancelled', 'بعد الإلغاء التصريح ملغي في القايمة مش متشال');
  N.ok(after && String(after.cancel_reason || '').indexOf('تغيير موعد') >= 0, 'سبب الإلغاء متسجل على التصريح', after && after.cancel_reason);

  // ---- ربط بوابة الويب: نفس المسارات بنفس المفاتيح ----
  const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/async function portalEntryPermits\(/.test(A), 'شاشة تصاريح الدخول موجودة في بوابة الويب');
  N.ok(/items\.push\(\['permits', 'تصاريح الدخول'/.test(A), 'الشاشة في قايمة تنقل بوابة العميل');
  N.ok(/k === 'permits' && hm\.kind === 'client'[^\n]*portalEntryPermits\(\)/.test(A), 'الراوت بيوصّل لشاشة التصاريح');
  N.ok(/api\('portal\/entry-permits'\)/.test(A), 'الشاشة بتقرا GET portal/entry-permits');
  N.ok(/api\('portal\/entry-permits', \{ method: 'POST', body: \{ op_code: op, site_name:/.test(A), 'الإصدار بينادي POST بالحقلين op_code و site_name');
  N.ok(/api\('portal\/entry-permits\/' \+ encodeURIComponent\(p\.code\) \+ '\/cancel', \{ method: 'POST', body: \{ reason:/.test(A), 'الإلغاء بينادي مسار cancel بسبب الإلغاء');
  N.ok(/askConfirm\(/.test(A.slice(A.indexOf('async function portalEntryPermits('), A.indexOf('async function portalEntryPermits(') + 6000)), 'الإلغاء بيسأل تأكيد قبل النداء');

  N.done();
})();
