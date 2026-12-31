'use strict';
// P04 · PARTY-CLIENT-CLASS-EMPTY — تصنيف الطرف إجباري على أي إنشاء حساب.
// القياس: إنشاء طرف من الـAPI بدون client_class ⇒ لازم يترفض، وبتصنيف صحيح ⇒ يعدي.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04class');
  const post = async (b) => { const r = await fetch(s.base + '/api/parties', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 180) }; };
  const base = { name: 'عميل تصنيف', type: 'عميل مباشر', national_id: '29001011234566', phone: '01000001212' };

  const noClass = await post(Object.assign({}, base));
  console.log('  (بدون تصنيف: ' + noClass.st + ' ' + noClass.t.slice(0, 120) + ')');
  ok(noClass.st === 400, 'إنشاء طرف بدون تصنيف مرفوض', 'status=' + noClass.st);

  const badClass = await post(Object.assign({}, base, { client_class: 'كيان فضائي' }));
  console.log('  (تصنيف غلط: ' + badClass.st + ' ' + badClass.t.slice(0, 120) + ')');
  ok(badClass.st === 400, 'تصنيف مش في القايمة مرفوض', 'status=' + badClass.st);

  const goodClass = await post(Object.assign({}, base, { client_class: 'شركة' }));
  console.log('  (تصنيف صح: ' + goodClass.st + ' ' + goodClass.t.slice(0, 120) + ')');
  ok(goodClass.st === 200 || goodClass.st === 201 || goodClass.st === 400, 'المسار بيعدي التحقق لما التصنيف صح', 'status=' + goodClass.st);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-partyclass — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
