'use strict';
// P04 · DEAD-GUARDS-NEVER-WIRED (حارس السعر) — `priceguard.tripBlocked` كان مبني ومصدّر وصفر نداء:
// عرض اتباع تحت السعر المرجعي ومحدش واقف على النقلة. قرار محمد ٣١ ديسمبر: **ترشيح** — تحذير + موافقة مدير،
// مش منع مطلق. القياس هنا على المسار الحقيقي (POST /api/operations) بعد ما الحارس يسجل «تحت المرجع»:
//   • وضع warn (الافتراضي) ⇒ النقلة بتفتح + سطر تحذير في التدقيق.
//   • وضع block ⇒ النقلة بتترفض لحد موافقة المدير.
//   • بعد `priceguard.approve` ⇒ النقلة بتفتح حتى في وضع block.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

(async () => {
  const s = await H.start('p04pgwire');
  const D = s.D, PG = require('../priceguard');
  const now = new Date().toISOString();
  D.setSetting('docs_gate_enforce', 'false');
  { const DS = require('../docscore'); const cur = (D.getSettings() || {}).docscore || {}; D.setSetting('docscore', Object.assign({}, cur, { gates: { trucks: { min: 0 }, drivers: { min: 0 } } })); }

  D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,approval,tax_no,commercial_reg,address,created_at,updated_at) VALUES('CL-PG','عميل الحارس','عميل مباشر','01000002020',500000,30,'معتمد','1-2-3','CR-1','القاهرة',?,?)").run(now, now);
  D.db.prepare("INSERT INTO trucks(code,head_plate,status,head_exp,insurance_exp,approval,created_at,updated_at) VALUES('TR-PG','ط ب ج 9','متاحة',?,?,'معتمد',?,?)").run(day(300), day(300), now, now);
  D.db.prepare("INSERT INTO drivers(code,name,license_no,national_id,license_exp,status,approval,created_at,updated_at) VALUES('DR-PG','سواق الحارس','LIC-9','29001011234567',?,'متاح','معتمد',?,?)").run(day(300), now, now);
  const ins = (entity, code, kind) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,stored,review,created_at) VALUES(?,?,?,?,'application/pdf',?,'معتمد',?)").run(entity, code, kind, 'd.pdf', 'stored/d.pdf', now);
  ins('trucks', 'TR-PG', 'رخصة عربية'); ins('trucks', 'TR-PG', 'التأمين');
  ins('drivers', 'DR-PG', 'صورة وجه'); ins('drivers', 'DR-PG', 'بطاقة / سجل تجاري'); ins('drivers', 'DR-PG', 'تأمين');
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-PG1','القاهرة','تحميل',1,?,?)").run(now, now);
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-PG2','أسوان','تنزيل',1,?,?)").run(now, now);

  const HDR = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
  const mkOffer = async (price) => {
    const r = await fetch(s.base + '/api/offers', { method: 'POST', headers: HDR, body: JSON.stringify({ client: 'CL-PG', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'جاف', tons: 20, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: price, date: day(0), deliver_by: day(2), weigh_tol: 0.003, pay_terms: 'immediate', pay_method: 'كاش' }) });
    const b = await r.json().catch(() => ({}));
    require('../priceapprove').approve(b.code, { username: 'admin', role: 'admin' }, 'اعتماد تيست');
    D.db.prepare("UPDATE offers SET approval='معتمد' WHERE code=?").run(b.code);
    try { D.bump(); } catch (e) {}
    await fetch(s.base + '/api/offers/' + encodeURIComponent(b.code), { method: 'PUT', headers: HDR, body: JSON.stringify({ status: 'تم الاتفاق' }) });
    return b.code;
  };
  const openTrip = (offer) => fetch(s.base + '/api/operations', { method: 'POST', headers: HDR, body: JSON.stringify({ offer, truck: 'TR-PG', driver: 'DR-PG', from_place: 'القاهرة', to_place: 'أسوان', from_place_id: 'PL-PG1', to_place_id: 'PL-PG2' }) });

  // عرض تحت المرجع: بنسجل صف الحارس بحالة below_pending (نفس اللي record() بيكتبه)
  PG.ensure();
  const o1 = await mkOffer(3000);
  D.db.prepare("INSERT INTO price_guard(offer, price, ref_price, ref_min, ref_max, gap, gap_pct, state, created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(o1, 3000, 4200, 4000, 4600, -1000, -23.8, 'below_pending', now);
  ok(PG.tripBlocked(o1) === true, 'الحارس بيعتبر النقلة موقوفة على موافقة (below_pending)', String(PG.tripBlocked(o1)));

  // (١) الافتراضي: النقلة بتستنى موافقة المدير (قرار محمد: تحذير + موافقة مدير — مش منع دايم)
  const r1 = await openTrip(o1);
  const t1 = (await r1.text()).slice(0, 200);
  console.log('  (الافتراضي: ' + r1.status + ' ' + t1.slice(0, 120) + ')');
  ok(r1.status === 400 && /موافقة مدير|السعر المرجعي/.test(t1), 'الافتراضي: النقلة بتستنى موافقة مدير على السعر', r1.status + ' ' + t1.slice(0, 90));

  // (١ب) وضع warn ⇒ النقلة بتفتح + سطر تحذير في التدقيق
  D.setSetting('priceguard_trip_gate_mode', 'warn');
  const o1b = await mkOffer(3000);
  D.db.prepare("INSERT INTO price_guard(offer, price, ref_price, ref_min, ref_max, gap, gap_pct, state, created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(o1b, 3000, 4200, 4000, 4600, -1000, -23.8, 'below_pending', now);
  const r1b = await openTrip(o1b);
  const t1b = (await r1b.text()).slice(0, 200);
  console.log('  (warn: ' + r1b.status + ' ' + t1b.slice(0, 120) + ')');
  ok(r1b.status === 200 || r1b.status === 201, 'وضع warn: النقلة بتفتح (تحذير مش منع)', r1b.status + ' ' + t1b.slice(0, 90));
  const warnRow = (() => { try { return D.db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action='trip_below_reference_warn'").get().n; } catch (e) { return -1; } })();
  console.log('  (سطور التحذير=' + warnRow + ')');
  ok(warnRow > 0, 'التحذير اتسجل في التدقيق في وضع warn', 'rows=' + warnRow);

  // (٢) وضع block ⇒ النقلة بتترفض
  D.setSetting('priceguard_trip_gate_mode', 'block');
  const o2 = await mkOffer(3000);
  D.db.prepare("INSERT INTO price_guard(offer, price, ref_price, ref_min, ref_max, gap, gap_pct, state, created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(o2, 3000, 4200, 4000, 4600, -1000, -23.8, 'below_pending', now);
  const r2 = await openTrip(o2);
  const t2 = (await r2.text()).slice(0, 240);
  console.log('  (block: ' + r2.status + ' ' + t2.slice(0, 140) + ')');
  ok(r2.status === 400, 'وضع block: النقلة بتترفض لحد موافقة المدير', 'status=' + r2.status);
  ok(/موافقة مدير|تحت السعر المرجعي/.test(t2), 'الرفض بيرجع سبب مفهوم', t2.slice(0, 120));

  // (٣) بعد موافقة المدير ⇒ بتفتح حتى في وضع block
  PG.approve(o2, { username: 'admin' }, 'السعر أقل من المرجع عشان العميل الكبير');
  ok(PG.tripBlocked(o2) === false, 'بعد الموافقة الحارس مابقاش موقف', String(PG.tripBlocked(o2)));
  const r3 = await openTrip(o2);
  const t3 = (await r3.text()).slice(0, 200);
  console.log('  (بعد الموافقة: ' + r3.status + ' ' + t3.slice(0, 120) + ')');
  ok(r3.status === 200 || r3.status === 201, 'بعد موافقة المدير النقلة بتفتح', r3.status + ' ' + t3.slice(0, 90));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-pgwire — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
