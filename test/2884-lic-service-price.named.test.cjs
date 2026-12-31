'use strict';
// test/2884-lic-service-price.named.test.cjs — 2884 + 2887: سعر خدمة الرخصة معلن قبل الطلب
//   القواعد (بعد قرار محمد ٣١ ديسمبر): (١) أجر ديزل من الإعدادات، افتراضي ٠
//   (٢) خدمة غير مسعّرة ⇒ الطلب بيتفتح بـ٠ و«حسب التفاوض» — مفيش رفض ٤٠٩
//   (٣) الرسوم الحكومية ٠ لحد إيصال معتمد · (٤) السعر بيتجمّد وقت الطلب.
const H = require('./_evharness').boot('lic2884');
const D = require('../db');
const LS = require('../licservice');

(async () => {

const OWNER = H.user('own2884', 'admin');
const OTHER = H.user('oth2884', 'admin');
const cO = H.sess(OWNER), cX = H.sess(OTHER);
const PARTY = 'OW-2884';
H.ins('parties', { code: PARTY, name: 'مالك 2884', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000002884' });
H.ins('trucks', { code: 'TR-2884', head_plate: 'س ص ٢٨٨٤', status: 'متاحة', approval: 'معتمد', supplier: PARTY, owner1: PARTY });
H.ins('trucks', { code: 'TR-2884B', head_plate: 'س ص ٢٨٨٥', status: 'متاحة', approval: 'معتمد', supplier: PARTY, owner1: PARTY });

const call = async (m, url, body, cookie) => {
  let out = null;
  const res = {};
  const p = String(url).replace(/^\/api\//, '').split('?')[0].split('/');
  const qs = String(url).includes('?') ? new URLSearchParams(String(url).split('?')[1]) : new URLSearchParams();
  const u = new URL('http://x' + String(url));
  const send = (r, c, o) => { res.code = c; out = o; };
  const mk = (st, m2) => Object.assign(new Error(m2), { status: st });
  try {
    await LS.route({ req: {}, res, url: u, p, method: m, u: { username: OWNER === 1 ? 'x' : 'own2884', role: 'admin' }, send, readBody: async () => body || {}, bad: (x) => mk(400, x), forbid: (x) => mk(403, x), nf: (x) => mk(404, x) });
  } catch (e) { return { code: e.status || 500, out: { error: e.message } }; }
  return { code: res.code || 200, out };
};

// ١) السعر من الإعدادات فقط — مفيش أرقام في الكود
H.ok('2884 · سعر الخدمة بيقرا من الإعدادات (صفر افتراضي = غير مسعّرة)', LS.quote('renew', { lic_fee_renew_gov: 0, lic_fee_renew_dizel: 0 }).priced === false, JSON.stringify(LS.quote('renew', {})));
// (فحص «١٥٠٠+٥٠٠=٢٠٠٠» بيتأكد من خلال الراوتر نفسه في فحص الإنشاء تحت — قراءة الإعدادات عند الموديول مكاشة)

// ٢) خدمة غير مسعّرة ⇒ الطلب بيتفتح بـ٠ و«حسب التفاوض» (قرار محمد ٣١ ديسمبر — بدل الرفض ٤٠٩)
const unpriced = await call('POST', '/api/lic-service/requests', { truck: 'TR-2884', service: 'renew' }, cO);
H.ok('2884 · خدمة غير مسعّرة ⇒ الطلب بيتفتح بـ٠ و negotiable (مش ٤٠٩)', unpriced.code === 200 && Number(((unpriced.out || {}).request || {}).total) === 0 && (unpriced.out || {}).negotiable === true, 'code=' + unpriced.code + ' · ' + JSON.stringify(unpriced.out).slice(0, 160));

// ٣) السعر بيتجمّد وقت الطلب — والرسوم الحكومية ماتدخلش من الإعداد، الأجر بس
D.setSetting('lic_fee_renew_gov', 1500); D.setSetting('lic_fee_renew_dizel', 500);
const req1 = await call('POST', '/api/lic-service/requests', { truck: 'TR-2884B', service: 'renew' }, cO);
H.ok('2884 · إنشاء الطلب: أجر ديزل ٥٠٠ من الإعدادات والرسوم الحكومية ٠ (بإيصال معتمد)', req1.code === 200 && Number(((req1.out || {}).request || {}).total) === 500 && Number(((req1.out || {}).request || {}).gov_fee) === 0, 'code=' + req1.code + ' · ' + JSON.stringify(req1.out).slice(0, 200));
D.setSetting('lic_fee_renew_gov', 2500); D.setSetting('lic_fee_renew_dizel', 900);
const after = await call('GET', '/api/lic-service/requests', null, cO);
const row = (((after.out && (after.out.requests || after.out.rows)) || []).filter(r => r.truck === 'TR-2884B')[0]) || {};
H.ok('2884 · تغيير الإعداد بعد الطلب مايغيّرش سعره (مجمّد)', Number(row.total) === 500, 'total=' + row.total + ' · row=' + JSON.stringify(row).slice(0, 140));

H.done();

})();
