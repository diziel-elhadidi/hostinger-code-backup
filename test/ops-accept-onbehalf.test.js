'use strict';
// ops-accept-onbehalf.test.js — OPS-ACCEPT-ONBEHALF (قرار محمد ٣١ ديسمبر ٢٠٢٦، ٣:٣٨ص)
//   المكتب يوافق بدل العميل/المالك/السواق: سبب مكتوب + تدقيق + مفتاح إعدادات.
const H = require('./_evharness').boot('opsaccept-ob');
const D = H.D;
const OPS = H.sess(H.user('oa_ops', 'operations', {}));
const ADMIN = H.sess(H.user('oa_admin', 'admin', {}));
const SALES = H.sess(H.user('oa_sales', 'sales', {}));
const OP = 'OP-OB-1';
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

H.ins('operations', { code: OP, status: 'جاري التنفيذ', truck: 'TR-OB', driver: 'DR-OB', client_ok: 'بانتظار موافقة العميل', is_test: 0, start_date: '2026-12-31' });
try { D.bump(); } catch (e) {}

(async () => {
  let r = await H.call('GET', '/api/ops-accept/settings', { cookie: OPS });
  ok(r.status === 200 && r.json && r.json.enabled === true, 'الإعداد الافتراضي مفتوح', r.status + ' ' + String(r.body).slice(0, 120));

  r = await H.call('POST', '/api/ops-accept/' + OP + '/onbehalf', { cookie: SALES, body: { who: 'all', reason: 'موافقة تجريبية' } });
  ok(r.status === 403, 'المبيعات ممنوعة من التجاوز', r.status);

  r = await H.call('POST', '/api/ops-accept/' + OP + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'اب' } });
  ok(r.status === 400 && /سبب/.test(String(r.body)), 'سبب قصير مرفوض', r.status + ' ' + String(r.body).slice(0, 100));

  r = await H.call('POST', '/api/ops-accept/' + OP + '/onbehalf', { cookie: OPS, body: { who: 'owner', reason: 'المالك مش مسجل دخول — وافق بالتليفون' } });
  const row1 = D.db.prepare('SELECT client_ok, owner_ok, driver_ok, owner_ok_by FROM operations WHERE code=?').get(OP);
  ok(r.status === 200 && row1.owner_ok === 'نعم' && row1.client_ok === 'بانتظار موافقة العميل', 'موافقة المالك لوحدها', r.status + ' ' + String(r.body).slice(0,200));
  ok(/بدل مالك العربية/.test(String(row1.owner_ok_by || '')), 'مسجل مين وافق بدل مين', row1.owner_ok_by);

  r = await H.call('POST', '/api/ops-accept/' + OP + '/onbehalf', { cookie: OPS, body: { who: 'all', reason: 'تكملة: العميل والسواق بالتليفون' } });
  const row2 = D.db.prepare('SELECT client_ok, owner_ok, driver_ok FROM operations WHERE code=?').get(OP);
  ok(r.status === 200 && row2.client_ok === 'موافق' && row2.driver_ok === 'نعم' && row2.owner_ok === 'نعم', 'التلاتة موافقين', JSON.stringify(row2));
  ok(Array.isArray(r.json.applied) && r.json.applied.some((x) => x.who === 'owner' && x.skipped === 'already_recorded'), 'المالك المسجل قبل كده ميتكتبش تاني', r.json.applied);

  let aud = null; try { aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='ops_accept_onbehalf'").get(); } catch (e) { aud = { c: 0, err: e.message }; }
  ok(aud && aud.c >= 2, 'سطر تدقيق لكل تجاوز', aud);

  r = await H.call('POST', '/api/ops-accept/settings', { cookie: ADMIN, body: { enabled: false } });
  ok(r.status === 200 && r.json.enabled === false, 'الإدارة العليا تقفل المفتاح', r.status + ' ' + String(r.body).slice(0, 100));
  H.ins('operations', { code: 'OP-OB-2', status: 'جاري التنفيذ', truck: 'TR-OB', driver: 'DR-OB', client_ok: 'بانتظار موافقة العميل', is_test: 0, start_date: '2026-12-31' });
  try { D.bump(); } catch (e) {}
  r = await H.call('POST', '/api/ops-accept/OP-OB-2/onbehalf', { cookie: OPS, body: { who: 'client', reason: 'محاولة والمفتاح مقفول' } });
  ok(r.status === 403, 'المفتاح المقفول بيمنع التجاوز', r.status + ' ' + String(r.body).slice(0, 120));

  r = await H.call('POST', '/api/ops-accept/settings', { cookie: OPS, body: { enabled: true } });
  ok(r.status === 403, 'التشغيل مش مسموح له يفتح/يقفل المفتاح', r.status);

  console.log('\nالنتيجة: ' + (fails ? 'فشل ' + fails : 'نجح') );
  H.done(null, { pass: 8, fail: fails });
})();
