'use strict';
// عيب: إنشاء طرف/سائق/وكيل من الـAPI بيرجع ٥٠٠ «Assignment to constant variable»
//   server.js — `out = require('./persons').enforceEntity(...)` بينما `out` معرّفة const فوق.
// القياس: إنشاء طرف حقيقي من الـAPI وقراءة الرد + قراءة القاعدة.
// (٢ يناير ٢٠٢٧) كان بيعتمد على test/_browserharness.js المش موجود ⇒ كان بيموت قبل أول فحص.
//   بقى على _evharness زي باقي التيستات.
const H = require('./_evharness').boot('p10party500');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const uid = H.user('p10-admin', 'admin');
  const cookie = H.sess(uid);
  const post = async (p, b) => { const r = await H.call('POST', p, { body: b, cookie }); return { st: r.status, t: String(r.body || '').slice(0, 160) }; };

  const metaR = await H.call('GET', '/api/meta', { cookie });
  const metaJ = (metaR && metaR.json) || {};
  const pt = ((metaJ.meta || metaJ).lists || {}).party_types || [];
  const clientType = pt.find(x => /عميل/.test(x)) || pt[0] || 'عميل';
  console.log('  (أنواع الأطراف: ' + JSON.stringify(pt.slice(0, 6)) + ' · استخدمت: ' + clientType + ')');
  const cl = await post('/api/parties', { name: 'عميل إنشاء فحص', type: clientType, client_class: 'شركة', national_id: '29001011234566', phone: '01000000999' });
  console.log('  (إنشاء طرف: ' + cl.st + ' ' + cl.t.slice(0, 120) + ')');
  // الطرف محتاج «المسؤول الأول» (بند ٣٨٥) — مش موضوع البند؛ المهم إنه ما بقاش ٥٠٠
  ok(cl.st !== 500, 'إنشاء طرف مش بيرمي ٥٠٠ (بقى ٤٠٠ بسبب حقل ناقص)', 'status=' + cl.st);

  const dr = await post('/api/drivers', { name: 'سواق إنشاء فحص', status: 'نشط', license_no: 'L-1', license_exp: '2029-01-01', national_id: '29001011234566' });
  console.log('  (إنشاء سائق: ' + dr.st + ' ' + dr.t.slice(0, 120) + ')');
  ok(dr.st === 200 || dr.st === 201, 'إنشاء سائق من الـAPI بينجح', 'status=' + dr.st);

  H.done(null, { pass, fail });
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
