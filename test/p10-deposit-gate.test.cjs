'use strict';
// P10 · UJ-DEP-26 — بوابة الديبوزيت قبل التحرك: مفيش تحميل بضاعة قبل تحصيل مستحق مرحلة الوصول.
// القياس: نقلة بسعر عميل ومفيش تحصيل + load_pay_gate_mode=block ⇒ «تم التحميل» مرفوض برسالة الديبوزيت.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10dep');
  const now = new Date().toISOString();
  try { s.D.setSetting('load_pay_gate_mode', 'block'); } catch (e) { }
  try { s.D.setSetting('docscore', { gates: { trucks: { min: 0 }, drivers: { min: 0 } } }); } catch (e) { }
  s.D.db.prepare("INSERT INTO trucks(code,head_plate,status,type,approval,created_at,updated_at) VALUES('TR-DP','د ي 2222','متاحة','جامبو','معتمد',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO operations(code,status,truck,c_rate,qty_plan,start_date,created_at,updated_at) VALUES('OP-DP','جاري التنفيذ','TR-DP',10000,1,'2026-12-31',?,?)").run(now, now);
  try { s.D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('operations','OP-DP','صور التحميل','load.jpg','image/jpeg',10,'seed',?)").run(now); } catch (e) { }

  const put = async (b) => { const r = await fetch(s.base + '/api/operations/OP-DP', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 220) }; };
  const blocked = await put({ status: 'تم التحميل', start_date: '2026-12-31' });
  console.log('  (بدون تحصيل: ' + blocked.st + ' ' + blocked.t.slice(0, 160) + ')');
  ok(blocked.st !== 200, 'مفيش تحميل قبل تحصيل الديبوزيت', 'status=' + blocked.st);
  ok(/دفع|مستحق|ديبوزيت|تحصيل/.test(blocked.t), 'الرسالة بتقول إن السبب فلوس مستحقة', blocked.t.slice(0, 120));
  const st = s.D.db.prepare("SELECT status FROM operations WHERE code='OP-DP'").get();
  ok(st.status !== 'تم التحميل', 'حالة النقلة ما اتغيّرتش', st.status);

  // الوضع warn: يعدي بس يسجل
  s.D.setSetting('load_pay_gate_mode', 'warn');
  const warned = await put({ status: 'تم التحميل', start_date: '2026-12-31' });
  console.log('  (وضع warn: ' + warned.st + ')');
  ok(warned.st === 200, 'وضع warn بيسمح بالتحميل (بيسجل بس)', 'status=' + warned.st);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-deposit — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
