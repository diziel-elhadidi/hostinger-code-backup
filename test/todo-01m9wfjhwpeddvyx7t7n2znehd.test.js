'use strict';
// ============================================================================
// test/todo-01m9wfjhwpeddvyx7t7n2znehd.test.js — «العميل يدوّر على عربيات بدل ما يستنى العروض»
//   (+ todo-01MA2AT6JZ3YGEH0FHF2Z8CXHH: الرادار أثناء إنشاء الطلب)
//   قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main — الخيار (أ):
//   العميل **مايشوفش عربيات**؛ بيكتب طلب بحث، الطلب بيتحوّل للتشغيل بإشعار، والتشغيل بيرد بعرض.
//   التيست بيقيس الحلقة كاملة على المسارات الحقيقية: إنشاء · إشعار · قايمة · رد بعرض · عزل الأطراف.
//   node test/todo-01m9wfjhwpeddvyx7t7n2znehd.test.js
// ============================================================================
const H = require('./_evharness').boot('find-trucks');
const D = require('../db');
const CS = require('../clientsearch');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  CS.ensure();
  H.ins('parties', { code: 'CL-FT', name: 'عميل بحث', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-FT2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const today = H.D.now().slice(0, 10);
  H.ins('offers', { code: 'OF-FT', client: 'CL-FT', status: 'جديد', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('offers', { code: 'OF-FT2', client: 'CL-FT2', status: 'جديد', approval: 'معتمد', date: today, from_place: 'الجيزة', to_place: 'أسوان', trucks_needed: 1 });
  H.D.bump();

  const ck = H.sess(H.user('ft_client', 'portal', { party: 'CL-FT', perms: JSON.stringify({ owner: true, request: true }) }));
  const opsId = H.user('ft_ops', 'operations', {});
  const opsCk = H.sess(opsId);

  // ١) العميل بيسجّل طلب بحث
  const r1 = await H.call('POST', '/api/portal/search-requests', { cookie: ck, body: { from_place: 'القاهرة', to_place: 'أسوان', truck_type: 'نقل', tons: 20, trips: 2, note: 'مستعجل' } });
  ok(r1.status === 200, '١) إنشاء طلب بحث ٢٠٠', r1.status + ' ' + r1.body.slice(0, 160));
  const sr = (r1.json || {}).request || {};
  ok(/^SR-\d{4}$/.test(String(sr.code || '')), '١) الكود اتولّد', sr.code);
  ok(sr.status === 'مفتوح', '١) الحالة مفتوح', sr.status);
  const dbRow = D.db.prepare('SELECT * FROM client_search_requests WHERE code=?').get(sr.code);
  ok(!!dbRow && dbRow.party === 'CL-FT', '١) الصف متسجل على العميل الصح', dbRow && dbRow.party);
  ok(Number(dbRow.tons) === 20 && Number(dbRow.trips) === 2, '١) الكمية والنقلات اتسجلوا', JSON.stringify({ t: dbRow.tons, n: dbRow.trips }));
  ok(!!D.db.prepare("SELECT 1 x FROM audit WHERE action='client_search_request' AND code=?").get(sr.code), '١) الإنشاء اتسجل في التدقيق', 'audit');

  // ٢) إشعار التشغيل
  const notif = D.db.prepare('SELECT * FROM notifications WHERE tag=?').all('csr-' + sr.code);
  ok(notif.length >= 1, '٢) إشعار للتشغيل اتسجل', notif.length);
  ok(notif.some((n) => Number(n.user_id) === Number(opsId)), '٢) الإشعار رايح لمستخدم التشغيل', notif.map((n) => n.user_id));

  // ٣) التحقق: من غير مكانين مفيش طلب
  const r2 = await H.call('POST', '/api/portal/search-requests', { cookie: ck, body: { from_place: 'القاهرة' } });
  ok(r2.status === 400, '٣) من غير مكان التسليم ٤٠٠', r2.status + ' ' + r2.body.slice(0, 120));

  // ٤) عزل الأطراف: طلب طرف تاني مش بيظهر للعميل
  CS.create('CL-FT2', { from_place: 'الجيزة', to_place: 'أسوان' }, { username: 'other' });
  const r3 = await H.call('GET', '/api/portal/search-requests', { cookie: ck });
  ok(r3.status === 200, '٤) قايمة طلباته ٢٠٠', r3.status);
  const mine = (r3.json || {}).items || [];
  ok(mine.length === 1 && mine[0].party === undefined, '٤) بيشوف طلباته بس (ومفيش حقل party في الرد)', mine.map((x) => x.code).join(','));
  ok(mine.every((x) => !('truck' in x) && !('plate' in x) && !('supplier' in x)), '٤) مفيش أي عربية ولا مورد في الرد', Object.keys(mine[0] || {}).join(','));

  // ٥) التشغيل بيشوف الكل، والعميل مابيشوفش قايمة التشغيل
  const r4 = await H.call('GET', '/api/search-requests', { cookie: opsCk });
  ok(r4.status === 200, '٥) قايمة التشغيل ٢٠٠', r4.status);
  ok(((r4.json || {}).items || []).length >= 2, '٥) التشغيل شايف طلبات كل العملاء', ((r4.json || {}).items || []).length);
  const r5 = await H.call('GET', '/api/search-requests', { cookie: ck });
  ok(r5.status === 403, '٥) العميل ممنوع من قايمة التشغيل', r5.status);

  // ٦) التشغيل بيرد بعرض على نفس العميل
  const r6 = await H.call('POST', '/api/search-requests/' + sr.code + '/handle', { cookie: opsCk, body: { offer_code: 'OF-FT' } });
  ok(r6.status === 200, '٦) الرد بعرض ٢٠٠', r6.status + ' ' + r6.body.slice(0, 160));
  const after = D.db.prepare('SELECT * FROM client_search_requests WHERE code=?').get(sr.code);
  ok(after.status === 'اتحوّل لعرض', '٦) الحالة بقت «اتحوّل لعرض»', after.status);
  ok(after.offer_code === 'OF-FT', '٦) العرض اتسجل على الطلب', after.offer_code);
  const cliNotif = D.db.prepare("SELECT * FROM notifications WHERE tag=?").all('csr-offer-' + sr.code);
  ok(cliNotif.length >= 1, '٦) العميل اتبعتله إشعار بالعرض', cliNotif.length);

  // ٧) عرض على عميل تاني مابيتقبلش
  const r7 = await H.call('POST', '/api/search-requests/' + sr.code + '/handle', { cookie: opsCk, body: { offer_code: 'OF-FT2' } });
  ok(r7.status === 400, '٧) عرض عميل تاني ٤٠٠', r7.status + ' ' + r7.body.slice(0, 120));

  // بنيوي (مش دليل سلوك)
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf("api('portal/search-requests'") > -1, 'بنيوي: الشاشة بتبعت الطلب للمسار', 'post');
  ok(/items\.push\(\['find-trucks'/.test(APP), 'بنيوي: تاب «دوّر على عربيات» في التنقل', 'nav');
  ok(APP.indexOf('radar/client') === -1, 'بنيوي: بوابة الويب مابتناديش رادار العربيات (قرار أ)', 'radar');

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
