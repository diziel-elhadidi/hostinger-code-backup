'use strict';
// CLIENT-APP-DIVERSION — طلب التحويلة من بوابة العميل: الراوت موجود وبيرجّع الطلب، والمسار المطلوب للتطبيق موثّق
const N = require('./_named')('CLIENT-APP-DIVERSION');
const H = require('./_evharness').boot('diversion');
const PARTY = 'CD-DIV1';
const OP = 'OP-DIV1';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const CK = H.sess(H.user('u_div_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true }) }));
H.ins('offers', { code: 'OFF-DIV1', client: PARTY, status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', date: H.D.now().slice(0, 10), tons: 20 });
H.ins('operations', { code: OP, offer: 'OFF-DIV1', status: 'في الطريق', approval: 'معتمد', start_date: H.D.now().slice(0, 10), to_place: 'أسيوط', client: PARTY });
H.ins('places', { code: 'PL-DIV1', name: 'المنيا' });
H.D.bump();
const post = (path, body) => {
  const s = JSON.stringify(body || {});
  return H.call('POST', '/api/portal' + path, { cookie: CK, body, headers: { 'content-length': String(Buffer.byteLength(s)) } });
};

(async () => {
  // المسار الحقيقي اللي على السيرفر — التطبيق لازم ينادي عليه بالحرف
  let r = await post('/shipments/' + OP + '/diversion', { to_place: 'المنيا', km_added: 40, note: 'العميل طلب تغيير الوجهة' });
  N.ok(r.status === 200, 'POST /api/portal/shipments/<code>/diversion ⇒ ٢٠٠', r.status + ' ' + String(r.body).slice(0, 220));
  const d = (r.json || {}).diversion || {};
  N.ok(!!d.id, 'والرد فيه طلب التحويلة برقمه', JSON.stringify(d).slice(0, 200));
  N.ok(String(d.new_to || d.to_place || '') === 'المنيا', 'والوجهة الجديدة محفوظة', JSON.stringify(d).slice(0, 200));
  const row = H.D.withTest(() => H.db.prepare('SELECT op, new_to, status FROM op_diversions WHERE op=?').get(OP)) || {};
  N.ok(String(row.op || '') === OP && String(row.new_to || '') === 'المنيا', 'والطلب اتكتب على النقلة الصح', JSON.stringify(row));

  // نفس الوجهة الحالية ⇒ رفض مفهوم (مش 500)
  r = await post('/shipments/' + OP + '/diversion', { to_place: 'أسيوط' });
  N.ok(r.status === 400 || r.status === 409, 'وجهة = الوجهة الحالية أو طلب مفتوح ⇒ رفض برسالة', r.status + ' ' + String(r.body).slice(0, 160));

  // تأكيد العميل على التحويلة (التلات تأكيدات)
  r = await post('/shipments/' + OP + '/diversion/confirm', {});
  N.ok(r.status === 200 || r.status === 409, 'تأكيد العميل على التحويلة بيرد ٢٠٠ أو ٤٠٩ بسبب', r.status + ' ' + String(r.body).slice(0, 160));

  // الشاشة بتقرا التحويلات من tripdiversion (نفس اللي بيستخدمه تفاصيل الشحنة)
  const TD = require('../tripdiversion');
  const list = TD.list(OP) || [];
  N.ok(list.length >= 1, 'قايمة تحويلات النقلة فيها الطلب', JSON.stringify(list).slice(0, 200));
  const openDiv = TD.openOf(OP);
  N.ok(!!openDiv && String(openDiv.op || openDiv.op_code || '') === OP, 'والتحويلة مفتوحة على النقلة', JSON.stringify(openDiv || {}).slice(0, 200));
  const view = TD.view(openDiv) || {};
  N.ok(!!(view.status || view.new_to), 'ولها عرض للشاشة (حالة ووجهة)', JSON.stringify(view).slice(0, 200));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
