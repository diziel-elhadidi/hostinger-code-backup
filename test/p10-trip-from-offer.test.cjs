'use strict';
// P10 · ثلاثة بنود على fixture واحد كامل (سائق موثّق + عربية + أماكن):
//   TRIP-AGREED-PRICE-NOT-COPIED-FROM-OFFER — سعر النقلة لازم يتنقل من العرض المتفق عليه
//   OFFER-ONE-TRIP-ONLY — العرض بيتحول لنقلة واحدة بس
//   TRIP-MULTIPLE-ACTIVE-PER-TRUCK — مفيش أكتر من نقلة نشطة على نفس العربية
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10tripfx');
  const now = new Date().toISOString();
  const D = s.D.db;
  try { s.D.setSetting('credit_gate_mode', 'off'); } catch (e) { }
  try { s.D.setSetting('docscore', { gates: { trucks: { min: 0 }, drivers: { min: 0 } } }); } catch (e) { }

  D.prepare("INSERT INTO parties(code,name,type,phone,client_class,tax_no,address,credit_limit,credit_days,approval,created_at,updated_at) VALUES('CL-TF','عميل النقلات','عميل','01000000888','شركة','123456789','القاهرة',500000,30,'معتمد',?,?)").run(now, now);
  for (const [c, n] of [['PL-CAI', 'القاهرة'], ['PL-ASW', 'أسوان']]) { try { D.prepare("INSERT INTO places(code,name,created_at,updated_at) VALUES(?,?,?,?)").run(c, n, now, now); } catch (e) { } }
  // سائق موثّق: رخصة سارية + رقم قومي سليم + صورة وجه معتمدة + نقلة سابقة (تعفي من مستندات أول نقلة)
  D.prepare("INSERT INTO drivers(code,name,status,approval,license_no,license_class,license_exp,national_id,created_at,updated_at) VALUES('DR-TF','سواق النقلات','نشط','معتمد','LIC-9','ثالثة','2029-01-01','29001011234566',?,?)").run(now, now);
  D.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,review,created_at) VALUES('drivers','DR-TF','صورة وجه','face.jpg','image/jpeg',10,'seed','معتمد',?)").run(now);
  D.prepare("INSERT INTO trucks(code,head_plate,status,type,approval,head_exp,insurance_exp,created_at,updated_at) VALUES('TR-TF','ن ه 7777','متاحة','جامبو','معتمد','2029-01-01','2029-01-01',?,?)").run(now, now);
  // نقلة سابقة مكتملة للسواق — تعفيه من مستندات أول نقلة (سجل تجاري + تأمين)
  try { D.prepare("INSERT INTO operations(code,status,driver,start_date,created_at,updated_at) VALUES('OP-OLD','تم التسليم','DR-TF','2026-12-01',?,?)").run(now, now); } catch (e) { console.log('  (old trip seed: ' + String(e.message).slice(0, 50) + ')'); }
  const mkOffer = (code) => D.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,approval,created_at,updated_at) VALUES(?, '2026-12-31','CL-TF','القاهرة','أسوان','جاف',20,'طن','بالوزن',20,5000,'تم الاتفاق','معتمد',?,?)").run(code, now, now);
  mkOffer('OF-TF1'); mkOffer('OF-TF2');

  const post = async (b) => { const r = await fetch(s.base + '/api/operations', { method: 'POST', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 180) }; };
  const body = (offer) => ({ offer, status: 'جاري التنفيذ', start_date: '2026-12-31', from_place_id: 'PL-CAI', to_place_id: 'PL-ASW', driver: 'DR-TF', truck: 'TR-TF' });

  const first = await post(body('OF-TF1'));
  console.log('  (النقلة الأولى: ' + first.st + ' ' + first.t.slice(0, 120) + ')');
  ok(first.st === 200 || first.st === 201, 'النقلة الأولى اتعملت من العرض', 'status=' + first.st);
  const op1 = D.prepare("SELECT code, c_rate, qty_plan, truck, status FROM operations WHERE offer='OF-TF1'").get() || {};
  const qty = +op1.qty_plan || 0;
  ok(Math.round((+op1.c_rate || 0) * qty) === 5000, 'TRIP-AGREED-PRICE: إجمالي سعر العميل على النقلة (سعر×كمية) = سعر العرض 5000', 'c_rate=' + op1.c_rate + ' × qty_plan=' + qty);
  const full = D.prepare("SELECT * FROM operations WHERE offer='OF-TF1'").get() || {};
  const money = Object.fromEntries(Object.entries(full).filter(([k, v]) => /rate|total|price|qty|tons/.test(k) && v != null));
  console.log('  (أرقام النقلة: ' + JSON.stringify(money) + ')');

  const second = await post(body('OF-TF1'));
  const n1 = D.prepare("SELECT COUNT(*) c FROM operations WHERE offer='OF-TF1'").get().c;
  console.log('  (نقلة تانية من نفس العرض: ' + second.st + ' · عدد النقلات على العرض=' + n1 + ')');
  ok(n1 === 1, 'OFFER-ONE-TRIP-ONLY: العرض اتحول لنقلة واحدة بس', 'count=' + n1 + ' status=' + second.st);

  const third = await post(body('OF-TF2'));
  const active = D.prepare("SELECT COUNT(*) c FROM operations WHERE truck='TR-TF' AND COALESCE(status,'') NOT IN ('تم التسليم','ملغاة','مقفلة مالياً','مرفوضة من المورد')").get().c;
  console.log('  (نقلة تانية على نفس العربية: ' + third.st + ' ' + third.t.slice(0, 110) + ' · نشطة=' + active + ')');
  ok(third.st !== 200 && third.st !== 201, 'TRIP-MULTIPLE-ACTIVE-PER-TRUCK: النظام بيرفض نقلة نشطة تانية على نفس العربية', 'status=' + third.st);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-trip-from-offer — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
