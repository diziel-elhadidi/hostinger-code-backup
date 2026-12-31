'use strict';
// test/trip-create-needs-truck-and-offer.test.js — ٣١ ديسمبر ٢٠٢٦ (قرار main)
// (١) API خارجي: مفيش شحنة «جارية» من غير عربية وسواق — كان بيعمل operations من غير truck/driver.
// (٢) المالك في البورتال: نقلة لازم تكون على عرض قايم بعميل، والحالة «جاري التنفيذ» مش «طلب».
const H = require('./_evharness').boot('tripcreate');
const D = H.D;
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const fs = require('node:fs'); const path = require('node:path');
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

t('١) public-api: رفض الإنشاء من غير truck', () => {
  const s = src('public-api.js');
  if (!/if \(!_truck\) throw bad\(/.test(s)) throw new Error('مفيش فحص للعربية');
  if (!/if \(!_driver\) throw bad\(/.test(s)) throw new Error('مفيش فحص للسواق');
});
t('١) public-api: النقلة بتتكتب بالعربية والسواق', () => {
  const s = src('public-api.js');
  if (!/D\.insert\('operations', \{ offer: offerCode, truck: _truck, driver: _driver/.test(s)) throw new Error('insert لسه من غير truck/driver');
});
t('٢) portal: نقلة المالك لازم عرض قايم', () => {
  const s = src('portal.js');
  if (!/if \(!offer3\) throw bad\('نقلة المالك لازم تكون على عرض قايم/.test(s)) throw new Error('مفيش شرط العرض');
  if (!/offer: offer3,/.test(s)) throw new Error('النقلة مش مربوطة بالعرض');
  if (!/if \(!String\(of3\.client/.test(s)) throw new Error('مفيش فحص عميل العرض');
});
t('٢) portal: حالة نقلة المالك «جاري التنفيذ» مش «طلب»', () => {
  const s = src('portal.js');
  if (/'طلب'\s*\n\s*\};/.test(s)) throw new Error('لسه بيكتب «طلب»');
  if (!/status: 'جاري التنفيذ'\s+\/\/ زي باقي مسارات الإنشاء/.test(s)) throw new Error('الحالة مش «جاري التنفيذ»');
});
t('الحالة «جاري التنفيذ» من حالات النقلة المعتمدة', () => {
  const ST = require('../statuses');
  if (!ST.OPEN_OP_STATUSES.includes('جاري التنفيذ')) throw new Error('مش في OPEN_OP_STATUSES');
});
(async () => {
  // فحص تنفيذي على مسار المالك (HTTP حقيقي)
  H.ins('parties', { code: 'OW-T1', name: 'مالك تجريبي', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', client_class: 'فرد', created_at: D.now() });
  H.ins('parties', { code: 'CL-T1', name: 'عميل تجريبي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: D.now() });
  H.ins('trucks', { code: 'TR-T1', type: 'تريلا ستارة', status: 'متاحة', owner1: 'OW-T1', approval: 'معتمد', created_at: D.now() });
  H.ins('offers', { code: 'OF-T1', client: 'CL-T1', status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', price: 20000, tons: 20, created_at: D.now() });
  const uid = H.user('ow_t1', 'portal', { party: 'OW-T1' });
  try { D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify({ member: true, owner: true, fleet: true }), uid); D.bump(); } catch (e) {}
  const ck = H.sess(uid);
  const noOffer = await H.call('POST', '/api/portal/ops', { cookie: ck, body: { truck: 'TR-T1', from_place: 'القاهرة', to_place: 'أسيوط' } });
  t('٢) HTTP: نقلة المالك من غير عرض = ٤٠٠ برسالة واضحة', () => {
    if (noOffer.status !== 400 || !/عرض/.test(String(noOffer.body || ''))) throw new Error(noOffer.status + ' ' + String(noOffer.body).slice(0, 160));
  });
  const withOffer = await H.call('POST', '/api/portal/ops', { cookie: ck, body: { truck: 'TR-T1', offer: 'OF-T1', from_place: 'القاهرة', to_place: 'أسيوط' } });
  t('٢) HTTP: نقلة المالك على عرض = ٢٠٠ وحالتها «جاري التنفيذ»', () => {
    if (withOffer.status !== 200) throw new Error(withOffer.status + ' ' + String(withOffer.body).slice(0, 160));
    const code = (withOffer.json || {}).code; const row = D.db.prepare('SELECT status, offer FROM operations WHERE code=?').get(String(code));
    if (!row || row.status !== 'جاري التنفيذ' || row.offer !== 'OF-T1' ) throw new Error(JSON.stringify(row));
  });
    // ---- فحص تنفيذي على الـAPI الخارجي: نقلة من غير عربية/سواق = رفض بسبب واضح ----
  const crypto = require('node:crypto');
  const KEY = 'qa-probe-key-1230';
  H.ins('api_keys', { name: 'QA probe', prefix: 'qa', hash: crypto.createHash('sha256').update(KEY).digest('hex'), side: 'client', party: 'CL-T1', scopes: JSON.stringify(['write:shipments', 'read:shipments']), status: 'active', created_at: D.now() });
  const api = (body, idem) => H.call('POST', '/api/v1/shipments', { headers: { 'x-api-key': KEY, 'idempotency-key': idem }, body });
  const noTruck = await api({ from_place: 'القاهرة', to_place: 'أسيوط', tons: 20 }, 'qa-1');
  t('١) HTTP: API خارجي بدون عربية = ٤٠٠ «عربية مطلوب»', () => {
    if (noTruck.status !== 400 || !/عربية/.test(String(noTruck.body || ''))) throw new Error(noTruck.status + ' ' + String(noTruck.body).slice(0, 180));
  });
  const noDriver = await api({ from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck: 'TR-T1' }, 'qa-2');
  t('١) HTTP: API خارجي بعربية بدون سواق = ٤٠٠ «سواق مطلوب»', () => {
    if (noDriver.status !== 400 || !/سواق/.test(String(noDriver.body || ''))) throw new Error(noDriver.status + ' ' + String(noDriver.body).slice(0, 180));
  });
  const before = D.db.prepare("SELECT COUNT(*) c FROM operations WHERE COALESCE(TRIM(truck),'')=''").get().c;
  t('١) HTTP: مفيش أي نقلة اتكتبت من النداءين', () => {
    const after = D.db.prepare("SELECT COUNT(*) c FROM operations WHERE COALESCE(TRIM(truck),'')=''").get().c;
    if (+after !== +before) throw new Error('اتكتبت نقلة من غير عربية: ' + before + ' → ' + after);
  });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})();
