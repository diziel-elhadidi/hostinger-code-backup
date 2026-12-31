'use strict';
// P10 · حارس السعر — UJ-RT-4 (حد أدنى) · UJ-RT-5 (موافقة مدير) · UJ-RT-6 (تقرير انحراف) · UJ-RT-10 (الحارس)
// قرار محمد ٣١ ديسمبر: **ترشيح** — البيع تحت المرجع مسموح (مفيش رفض)، بس تحذير + موافقة مدير قبل ما النقلة تكمل،
// وكل نقلة اتباعت تحت المرجع تظهر في تقرير بالسبب ومين وافق.
const H = require('./_browserharness.js');
const PG = require('../priceguard.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('rt456');
  try { s.D.db.prepare("INSERT INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { }
  for (const q of ["UPDATE users SET email_verified=1 WHERE username='melhadidi'", "UPDATE users SET phone_verified=1 WHERE username='melhadidi'"]) { try { s.D.db.prepare(q).run(); } catch (e) { } }
  const now = new Date().toISOString();
  // عميل + عرض مطابق للتعريفة (الصالحية الجديدة ← مسطرد · فرش · ٣٠ طن) بسعر تحت الحد الأدنى
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,created_at,updated_at) VALUES('CL-P10','عميل حارس السعر','عميل','01000000111',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,truck_type,calc,price,status,created_at,updated_at) VALUES('OF-P10','2026-12-31','CL-P10','الصالحية الجديدة','مسطرد','جاف',30,'تريلا فرش (سطحة)','بالوزن',10000,'جديد',?,?)").run(now, now);

  // UJ-RT-4 + UJ-RT-10: الحارس بيوصّف البيع تحت المرجع (استشاري، مش منع)
  const chk = PG.check({ from_place: 'الصالحية الجديدة', to_place: 'مسطرد', truck_type: 'تريلا فرش (سطحة)', tons: 30, price: 10000 });
  ok(chk.applies === true, 'الحارس بيتفعّل على مسار من التعريفة', JSON.stringify({ applies: chk.applies }));
  ok(chk.below === true && chk.ref_min === 10625, 'البيع تحت الحد الأدنى بيتم رصده', 'min=' + chk.ref_min + ' gap=' + chk.gap);
  const above = PG.check({ from_place: 'الصالحية الجديدة', to_place: 'مسطرد', truck_type: 'تريلا فرش (سطحة)', tons: 30, price: 20000 });
  ok(above.below === false, 'سعر فوق المرجع مش بيتحذّر', 'state ok');
  const out = PG.check({ from_place: 'القاهرة', to_place: 'أسوان', truck_type: 'جامبو', tons: 10, price: 100 });
  ok(out.applies === false, 'حالة بره التعريفة مالهاش تحذير', JSON.stringify(out));

  const rec = PG.record({ offer: 'OF-P10', price: 10000, from_place: 'الصالحية الجديدة', to_place: 'مسطرد', truck_type: 'تريلا فرش (سطحة)', tons: 30, by: 'melhadidi' });
  ok(rec.state === 'below_pending', 'التسجيل بيدخل «مستني موافقة»', rec.state);

  // نعزل حارس السعر عن بوابة الدفع (بوابة الدفع بند تاني) — الوضع off للدريل بس
  try { s.D.setSetting('load_pay_gate_mode', 'off'); } catch (e) { }
  try { s.D.setSetting('truck_photos_required', 'off'); } catch (e) { }
  // UJ-RT-5: النقلة مش بتكمل قبل الموافقة، والبيع نفسه مش بيترفض
  s.D.db.prepare("INSERT INTO operations(code,offer,status,c_rate,created_at,updated_at) VALUES('OP-P10','OF-P10','جاري التنفيذ',10000,?,?)").run(now, now);
  // صورة تحميل — بوابة مستقلة عن حارس السعر، بنسجّلها عشان نعزل الحارس
  try { s.D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('operations','OP-P10','صور التحميل','load.jpg','image/jpeg',10,'seed',?)").run(now); } catch (e) { console.log('  (attachment seed: ' + String(e.message).slice(0, 60) + ')'); }
  const put = async (body) => { const r = await fetch(s.base + '/api/operations/OP-P10', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body) }); return { st: r.status, t: (await r.text()).slice(0, 200) }; };
  const blocked = await put({ status: 'تم التحميل', start_date: '2026-12-31' });
  ok(blocked.st === 400 && /موافقة مدير/.test(blocked.t), 'النقلة مبتكملش قبل موافقة المدير', 'status=' + blocked.st + ' ' + blocked.t.slice(0, 90));

  const appr = await fetch(s.base + '/api/price-guard/OF-P10/approve', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify({ reason: 'منافسة على نفس المسار — وافقت' }) });
  ok(appr.status === 200, 'موافقة المدير اتحفظت', 'status=' + appr.status + ' ' + (await appr.text()).slice(0, 100));
  const after = await put({ status: 'تم التحميل', start_date: '2026-12-31' });
  ok(after.st === 200, 'بعد الموافقة النقلة بتكمل', 'status=' + after.st + ' ' + after.t.slice(0, 80));

  // UJ-RT-6: تقرير الانحراف
  const rep = await fetch(s.base + '/api/price-guard/report', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const rj = await rep.json().catch(() => ({}));
  ok(rep.status === 200 && rj.count >= 1, 'تقرير الانحراف بيرجّع الصفوف', 'count=' + rj.count);
  const row = (rj.rows || []).find(r => r.offer === 'OF-P10');
  ok(!!row && row.state === 'below_approved' && row.approved_by === 'melhadidi' && /منافسة/.test(row.reason || ''), 'التقرير فيه مين وافق والسبب', JSON.stringify(row && { state: row.state, by: row.approved_by }));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' uj-rt-4-5-6-10 — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
