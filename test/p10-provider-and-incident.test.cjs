'use strict';
// P10 · UJ-PAY-07-3 (مزود الخدمة) + UJ-DISP-01 (أنواع النزاع والحادث)
// القياس: من الـAPI الحقيقي — قايمة أنواع النزاع من meta، وإنشاء مزود خدمة بتخصص، وإنشاء نزاع بنوع من القايمة.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10prov');
  const metaR = await fetch(s.base + '/api/meta', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const metaJ = await metaR.json().catch(() => ({}));
  const m = metaJ.meta || metaJ || {};
  const L = m.lists || {};
  const specs = L.provider_specialties || [];
  ok(specs.length > 0, 'UJ-PAY-07-3: قايمة تخصصات مزود الخدمة موجودة', JSON.stringify(specs.slice(0, 6)));
  const supClasses = L.supplier_classes || [];
  ok(supClasses.includes('خدمة'), 'UJ-PAY-07-3: فئة «خدمة» موجودة لمزود الخدمة', JSON.stringify(supClasses));

  const post = async (p, b) => { const r = await fetch(s.base + p, { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 180) }; };
  const prov = await post('/api/parties', { name: 'مزود سولار فحص', type: 'مورد', supplier_class: 'خدمة', provider_specialty: specs[0] || 'سولار', national_id: '29001011234566' });
  ok(prov.st === 200 || prov.st === 201, 'UJ-PAY-07-3: مزود خدمة بيتسجل بتخصصه', 'status=' + prov.st + ' ' + prov.t.slice(0, 110));

  const incTypes = L.incident_types || L.incident_kind || [];
  console.log('  (أنواع النزاع من meta: ' + JSON.stringify(incTypes.slice(0, 8)) + ')');
  ok(incTypes.length > 0, 'UJ-DISP-01: أنواع النزاع/الحادث معرّفة في النظام', 'count=' + incTypes.length);
  if (incTypes.length) {
    const inc = await post('/api/incidents', { type: incTypes[0], title: 'نزاع فحص UJ-DISP-01', details: 'تفاصيل فحص بند UJ-DISP-01', date: '2026-12-31', severity: (L.severity || L.incident_severity || [])[0] || 'متوسط' });
    console.log('  (إنشاء نزاع: ' + inc.st + ' ' + inc.t.slice(0, 120) + ')');
    ok(inc.st === 200 || inc.st === 201, 'UJ-DISP-01: نزاع بيتسجل بنوع من القايمة', 'status=' + inc.st);
    const bad = await post('/api/incidents', { type: 'نوع-وهمي-٩٩', title: 'نزاع بنوع غلط', date: '2026-12-31' });
    ok(bad.st !== 200 && bad.st !== 201, 'UJ-DISP-01: نوع مش في القايمة مرفوض', 'status=' + bad.st + ' ' + bad.t.slice(0, 90));
  }

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-provider-incident — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
