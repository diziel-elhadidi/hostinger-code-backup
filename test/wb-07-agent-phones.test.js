'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/wb-07-agent-phones.test.js — WB-07 / WB-03: أرقام التواصل ممنوعة على حساب الوكيل.
// القاعدة (قرار محمد): التواصل محادثة داخل النظام — الوكيل يشوف الكود والاسم والحالة، مش رقم الموبايل.
// البحث برقم الموبايل يفضل شغال (بيوصّل للسجل) لكن الرقم نفسه ما يرجعش في أي رد.
// التشغيل: node test/wb-07-agent-phones.test.js
const H = require('./_evharness').boot('wb07');

const AG = 'AG-001';
const DRV_PHONE = '01000000777';
const SIGN_PHONE = '01000000888';

(async () => {
  // وكيل + حساب وكيل
  H.ins('agents', { code: AG, name: 'وكيل الاختبار', status: 'نشط', trip_pct: 2, reg_fee: 500 });
  const uid = H.user('qa-agent', 'agent', { party: AG });
  H.db.prepare('UPDATE agents SET user_id=? WHERE code=?').run(uid, AG);
  // سائق على وكالته + مالك/مورد على وكالته + طلب تسجيل + دعوة ربط
  H.ins('drivers', { code: 'DR-001', name: 'سواق الاختبار', phone: DRV_PHONE, status: 'نشط', approval: 'معتمد', agent: AG });
  H.ins('signups', { user_id: 0, kind: 'driver', name: 'متقدم الاختبار', phone: SIGN_PHONE, status: 'جديد', agent: AG });
  H.ins('driver_invites', { agent: AG, driver: 'DR-001', status: 'بانتظار الرد', created_at: '2026-12-22', created_by: 'qa-agent' });
  const ck = H.sess(uid);
  const body = (r) => String(r.body || '');
  const hasPhone = (s, p) => s.indexOf(p) !== -1 || s.indexOf(p.slice(-9)) !== -1;

  // ١) الرئيسية: قائمة الدعوات ما فيهاش رقم السواق
  let r = await H.call('GET', '/api/agent/home', { cookie: ck });
  H.ok('GET agent/home بيرد 200', r.status === 200, r.status + ' ' + body(r).slice(0, 200));
  H.ok('home: مفيش رقم موبايل السواق في الرد', !hasPhone(body(r), DRV_PHONE), body(r).slice(0, 300));
  const inv = ((r.json || {}).invites || [])[0] || {};
  H.ok('home: صف الدعوة مفيهوش حقل driver_phone', !('driver_phone' in inv), JSON.stringify(inv).slice(0, 200));

  // ٢) البحث برقم الموبايل: بيوصل للسجل، والرقم ما بيرجعش
  r = await H.call('GET', '/api/agent/search?q=' + encodeURIComponent(DRV_PHONE), { cookie: ck });
  H.ok('GET agent/search بيرد 200', r.status === 200, r.status + ' ' + body(r).slice(0, 200));
  const found = ((r.json || {}).drivers || []);
  H.ok('search: البحث برقم الموبايل لسه بيوصل للسواق', found.length >= 1 && found[0].code === 'DR-001', JSON.stringify(found).slice(0, 200));
  const rowsJson = JSON.stringify({ drivers: (r.json || {}).drivers || [], parties: (r.json || {}).parties || [], signups: (r.json || {}).signups || [] });   // q بيرجع زي ما المستخدم كتبه — الفحص على الصفوف نفسها
  H.ok('search: رقم السواق مش في صفوف الرد', !hasPhone(rowsJson, DRV_PHONE), rowsJson.slice(0, 300));
  H.ok('search: رقم المتقدم مش في صفوف الرد', !hasPhone(rowsJson, SIGN_PHONE), rowsJson.slice(0, 300));

  // ٣) قايمة سائقين الوكيل: مفيش أرقام
  r = await H.call('GET', '/api/agent/drivers', { cookie: ck });
  H.ok('GET agent/drivers بيرد 200', r.status === 200, r.status + ' ' + body(r).slice(0, 200));
  H.ok('drivers: رقم السواق مش في القايمة', !hasPhone(body(r), DRV_PHONE), body(r).slice(0, 300));
  const row = ((r.json || {}).drivers || [])[0] || {};
  H.ok('drivers: صف السواق مفيهوش حقل phone', !('phone' in row), JSON.stringify(row).slice(0, 200));

  H.done();
})().catch((e) => { console.log('FAIL crash: ' + (e && e.stack || e)); process.exit(1); });
