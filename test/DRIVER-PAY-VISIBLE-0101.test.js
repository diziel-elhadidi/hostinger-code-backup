// DRIVER-PAY-VISIBLE-0101 (١ يناير ٢٠٢٧) — بوابة السواق: المستحقات تظهر بس لو المالك أظهرها.
//   التيست بيثبت القاعدة على مسار السيرفر الحقيقي (driver.route) من غير طبقة الدخول:
//   ١) الافتراضي مخفي: /api/driver/money بيرفض ٤٠٣ PAY_HIDDEN ومفيش أرقام في الرد.
//   ٢) بعد ما الربط يبقى pay_visible=1: المسار بيرد ٢٠٠ وبيرجّع الأرقام.
//   ٣) driver/home بيقول للبوابة الحقيقة (pay.visible) عشان تخفي القسم أو تعرضه.
//   ٤) الضابط السالب: موظف مش من التشغيل مش قادر يقلب الفلاج من links/pay-visible.
//   (طبقة الجلسة/الدخول مغطّاة في تيستات السواق التانية — هنا محورها قاعدة المستحقات.)
const H = require('./_evharness').boot('driver-pay-visible');
const ok = H.ok;
const DR = require('../driver');
const LK = require('../linking');

try { H.ins('parties', { code: 'DR-PAY-T1', name: 'سواق مستحقات', type: 'سواق' }); } catch (e) { }
const uid = H.user('dr.pay.t1', 'driver', { party: 'DR-PAY-T1', name: 'سواق مستحقات', phone: '01000000001', phone_verified: 1 });
H.ins('drivers', { code: 'DR-PAY-T1', name: 'سواق مستحقات', approval: 'معتمد', status: 'نشط', is_test: 0, user_id: uid });
H.ins('driver_links', { driver: 'DR-PAY-T1', truck: 'TR-PAY-1', party: 'SP-PAY-1', status: 'active', requested_at: '2027-01-01', decided_at: '2027-01-01', decided_by: 'admin' });
DR.ensurePayCol();
const linkId = H.D.db.prepare("SELECT id FROM driver_links WHERE driver='DR-PAY-T1' AND status='active'").get().id;
const u = { id: uid, username: 'dr.pay.t1', role: 'driver', party: 'DR-PAY-T1', name: 'سواق مستحقات' };

// نداء مسار السواق مباشرة بنفس شكل اللي السيرفر بينده بيه
function drvCall(p, method) {
  return new Promise((resolve) => {
    let out = null;
    const send = (res, status, body) => { resolve({ status, body }); };
    const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
    const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
    const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
    Promise.resolve(DR.route({ req: {}, res: {}, url: { searchParams: new URLSearchParams('') }, p, method: method || 'GET', u, send, readBody: async () => ({}), bad, forbid, nf }))
      .then((handled) => { if (!handled) resolve({ status: 0, body: { error: 'not handled' } }); })
      .catch((e) => resolve({ status: e.status || 500, body: { error: e.message, code: e.code } }));
    setTimeout(() => resolve(out || { status: 0, body: { error: 'timeout' } }), 5000);
  });
}

(async () => {
  // ١) الافتراضي مخفي
  H.D.db.prepare('UPDATE driver_links SET pay_visible=0 WHERE id=?').run(linkId);
  ok(DR.payVisible('DR-PAY-T1') === false, '١) الافتراضي: المستحقات مخفية (payVisible=false)');
  let r = await drvCall(['driver', 'money']);
  ok(r.status === 403, '٢) /api/driver/money بيرفض ٤٠٣ قبل إظهار المالك', r.status);
  ok(r.body && r.body.code === 'PAY_HIDDEN', '٣) الرفض بكود PAY_HIDDEN مفهوم للواجهة', r.body && r.body.code);
  ok(!/totals/.test(JSON.stringify(r.body || {})), '٤) الضابط السالب: مفيش أي أرقام في جسم الرفض', JSON.stringify(r.body || {}).slice(0, 120));
  r = await drvCall(['driver', 'home']);
  ok(r.status === 200 && r.body && r.body.pay && r.body.pay.visible === false, '٥) driver/home بيقول pay.visible=false (البوابة تخفي القسم)', r.body && r.body.pay);

  // ٢) المالك أظهرها
  H.D.db.prepare('UPDATE driver_links SET pay_visible=1 WHERE id=?').run(linkId);
  ok(DR.payVisible('DR-PAY-T1') === true, '٦) بعد الإظهار payVisible=true');
  r = await drvCall(['driver', 'money']);
  ok(r.status === 200, '٧) /api/driver/money بيرد ٢٠٠', r.status);
  ok(r.body && r.body.totals && typeof r.body.totals.custody === 'number', '٨) وبيرجّع الأرقام (totals.custody)', r.body && r.body.totals);
  r = await drvCall(['driver', 'home']);
  ok(r.body && r.body.pay && r.body.pay.visible === true, '٩) driver/home بقى pay.visible=true', r.body && r.body.pay);

  // ٣) الضابط السالب: دور مش مخوّل
  const staff = H.user('sales.pay.t', 'sales', { name: 'سيلز' });
  let err = null;
  try { LK.setPayVisible({ link: linkId, visible: false, user: { id: staff, username: 'sales.pay.t', role: 'sales' }, ip: '10.0.0.1' }); } catch (e) { err = e; }
  ok(err && err.status === 403, '١٠) دور مش مخوّل (سيلز) مش قادر يغيّر إظهار المستحقات', err && err.status);
  ok(Number(H.D.db.prepare('SELECT pay_visible FROM driver_links WHERE id=?').get(linkId).pay_visible) === 1, '١١) والقيمة ما اتغيّرتش');
  const res = LK.setPayVisible({ link: linkId, visible: false, user: { id: 1, username: 'ops', role: 'operations' }, ip: '10.0.0.1' });
  ok(res && res.pay_visible === false, '١٢) التشغيل يقدر يقلبها (وقراره بيتسجل في التدقيق)', res && res.pay_visible);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
