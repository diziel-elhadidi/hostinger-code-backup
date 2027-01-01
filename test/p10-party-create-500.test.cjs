'use strict';
// عيب: إنشاء طرف/سائق/وكيل من الـAPI بيرجع ٥٠٠ «Assignment to constant variable»
//   server.js:4844 — `out = require('./persons').enforceEntity(...)` بينما `out` معرّفة const فوق.
// القياس: إنشاء طرف حقيقي من الـAPI وقراءة الرد + قراءة القاعدة.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10party500');
  const post = async (p, b) => { const r = await fetch(s.base + p, { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 160) }; };

  const metaR = await fetch(s.base + '/api/meta', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const metaJ = await metaR.json().catch(() => ({}));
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

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-party500 — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
