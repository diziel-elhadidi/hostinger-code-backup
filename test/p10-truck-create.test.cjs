'use strict';
// P10 · UJ-OWNER-04 — إضافة شاحنة من الـAPI الحقيقي (بعد تجهيز نوع مقطورة قياسي في الدريل)
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10truck');
  try { s.D.db.prepare("INSERT OR IGNORE INTO trailer_types(code,name_ar,name_en,active,sort) VALUES('CURTAIN','ستارة','Curtain',1,1)").run(); } catch (e) { console.log('  (trailer_types: ' + String(e.message).slice(0, 60) + ')'); }
  try { s.D.setSetting('seed_probe_ts', String(Date.now())); } catch (e) { }   // bump النسخة عشان كاش trailer_types يتحدّث
  const post = async (p, b) => { const r = await fetch(s.base + p, { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 180) }; };

  const metaR = await fetch(s.base + '/api/meta', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const L = (((await metaR.json().catch(() => ({}))).meta || {}).lists) || {};
  let stdBody = L.std_body || [];
  if (!stdBody.length) { try { stdBody = require('../cargo').stdBodyNames() || []; } catch (e) { } }
  console.log('  (std_body: ' + JSON.stringify(stdBody.slice(0, 5)) + ')');

  const body = { head_plate: 'س ع 4040', type: (L.truck_types || ['جامبو'])[0], status: (L.truck_status || ['متاحة'])[0] };
  if (stdBody.length) body.body_type = stdBody[0];
  body.head_exp = '2029-01-01'; body.insurance_exp = '2029-01-01'; body.license_no = 'L-77';
  const tr = await post('/api/trucks', body);
  console.log('  (إنشاء عربية: ' + tr.st + ' ' + tr.t.slice(0, 140) + ')');
  ok(tr.st === 200 || tr.st === 201, 'إضافة عربية من الـAPI بينجح', 'status=' + tr.st);
  const row = s.D.db.prepare("SELECT code, type, status FROM trucks WHERE head_plate LIKE '%4040%'").get();
  ok(!!row, 'العربية اتسجلت فعلًا', JSON.stringify(row));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-truck-create — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
