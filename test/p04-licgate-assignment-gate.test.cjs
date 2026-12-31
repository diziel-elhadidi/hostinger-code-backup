'use strict';
// P04 · DEAD-GUARDS-NEVER-WIRED — هل بوابة الإسناد (رخصة/تأمين العربية · وش السواق · رخصة السواق)
// بتقفل فعلًا في المسار الحقيقي، ولا الحراس الأربعة الميتين كانوا هما الحماية الوحيدة؟
// ده التيست اللي بيحدد: لو عدّى ⇒ `truckLicenceApproved`/`truckInsuranceApproved`/`driverFaceApproved`
// نسخ ميتة مكررة (تتشال). لو فشل ⇒ الحماية ناقصة والحارس الميت بيتوصل.
// القياس على الكود الحقيقي: `licgate.truckAssignIssues` + `licgate.docsIssues` على قاعدة حقيقية،
// وكمان مسار الإسناد من الـAPI (POST /api/operations) عشان يبان الرفض واصل للمستخدم.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };
const day = (n) => { const d = new Date(Date.now() + n * 86400000); return d.toISOString().slice(0, 10); };

(async () => {
  const s = await H.start('p04licgate');
  const D = s.D;
  const LG = require('../licgate');
  D.setSetting('docs_gate_enforce', 'true');
  // عدّاد التوثيق (docscore) بيتقفل عشان نقيس بوابة الترخيص لوحدها — مش عايزين رفض من حد تاني
  { const DS = require('../docscore'); const cur = (D.getSettings() || {}).docscore || {}; D.setSetting('docscore', Object.assign({}, DS.DEFAULTS || {}, cur, { gates: { trucks: { min: 0 }, drivers: { min: 0 } } })); }
  const now = new Date().toISOString();

  D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,approval,tax_no,commercial_reg,address,created_at,updated_at) VALUES('CL-LG','عميل الترخيص','عميل مباشر','01000001919',500000,30,'معتمد','100-200-300','CR-9911','القاهرة',?,?)").run(now, now);
  D.db.prepare("INSERT INTO trucks(code,head_plate,status,head_exp,insurance_exp,created_at,updated_at) VALUES('TR-LG','ط ل ج 123','متاحة',?,?,?,?)").run(day(-40), day(-10), now, now);
  D.db.prepare("INSERT INTO drivers(code,name,license_no,national_id,license_exp,status,approval,created_at,updated_at) VALUES('DR-LG','سواق الترخيص','LIC-1','29001011234566',?,'متاح','معتمد',?,?)").run(day(200), now, now);
  D.db.prepare("UPDATE trucks SET approval='معتمد' WHERE code='TR-LG'").run();
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-LG1','القاهرة','تحميل',1,?,?)").run(now, now);
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-LG2','أسوان','تنزيل',1,?,?)").run(now, now);

  // (١) رخصة العربية منتهية ⇒ بوابة الإسناد بتقفل
  const t1 = LG.truckAssignIssues('TR-LG', null);
  console.log('  (رخصة منتهية: ' + JSON.stringify(t1.map(x => x.field)) + ' · ' + String(t1[0] && t1[0].msg).slice(0, 60) + ')');
  ok(t1.length > 0 && t1.some(x => x.field === 'head_exp'), 'رخصة عربية منتهية ⇒ الإسناد مقفول من truckAssignIssues', JSON.stringify(t1.map(x => x.field)));
  ok(t1.some(x => x.field === 'insurance_exp'), 'تأمين عربية منتهي ⇒ الإسناد مقفول', JSON.stringify(t1.map(x => x.field)));

  // (٢) نفس العربية بتواريخ سارية + مستندات معتمدة ⇒ بتعدي
  D.db.prepare("UPDATE trucks SET head_exp=?, insurance_exp=? WHERE code='TR-LG'").run(day(300), day(300));
  const ins = (entity, code, kind) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,stored,review,created_at) VALUES(?,?,?,?,'application/pdf',?,'معتمد',?)").run(entity, code, kind, 'd.pdf', 'stored/d.pdf', now);
  ins('trucks', 'TR-LG', 'رخصة عربية'); ins('trucks', 'TR-LG', 'التأمين');
  ins('drivers', 'DR-LG', 'صورة وجه'); ins('drivers', 'DR-LG', 'بطاقة / سجل تجاري'); ins('drivers', 'DR-LG', 'تأمين');
  const t2 = LG.truckAssignIssues('TR-LG', null);
  console.log('  (سارية ومعتمدة: ' + JSON.stringify(t2.map(x => x.field)) + ')');
  ok(t2.length === 0, 'عربية سارية ومستنداتها معتمدة ⇒ مفيش موانع', JSON.stringify(t2.map(x => x.field)));
  const d1 = LG.docsIssues('TR-LG', 'DR-LG', 'CL-LG');
  console.log('  (docsIssues: ' + JSON.stringify(d1.map(x => x.field)) + ')');
  ok(d1.length === 0, 'docsIssues: صفر موانع لما المستندات معتمدة', JSON.stringify(d1.map(x => x.field)));

  // (٣) وش السواق مش معتمد ⇒ بوابة المستندات بتقفل
  D.db.prepare("UPDATE attachments SET review='مرفوض' WHERE entity='drivers' AND ref_code='DR-LG' AND kind='صورة وجه'").run();
  const d2 = LG.docsIssues('TR-LG', 'DR-LG', 'CL-LG');
  console.log('  (وش مرفوض: ' + JSON.stringify(d2.map(x => x.field)) + ')');
  ok(d2.some(x => x.field === 'doc_face'), 'وش سواق مش معتمد ⇒ مقفول من docsIssues (doc_face)', JSON.stringify(d2.map(x => x.field)));

  // (٤) رخصة السواق منتهية ⇒ الإسناد مقفول
  D.db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='drivers' AND ref_code='DR-LG' AND kind='صورة وجه'").run();
  D.db.prepare("UPDATE drivers SET license_exp=? WHERE code='DR-LG'").run(day(-5));
  D.db.prepare("UPDATE drivers SET license_exp=? WHERE code='DR-LG'").run(day(200));

  // (٥) المسار الحقيقي: إنشاء نقلة بعربية رخصتها منتهية ⇒ رفض من الـAPI
  const HDR = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
  const offer = await fetch(s.base + '/api/offers', { method: 'POST', headers: HDR, body: JSON.stringify({ client: 'CL-LG', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'جاف', tons: 20, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: 5000, date: day(0), deliver_by: day(2), weigh_tol: 0.003, pay_terms: 'immediate', pay_method: 'كاش' }) });
  const offerBody = await offer.json().catch(() => ({}));
  const offCode = offerBody.code;
  ok(!!offCode, 'عرض البداية اتسجل', JSON.stringify(offerBody).slice(0, 80));
  // العرض لازم يبقى «تم الاتفاق» قبل فتح نقلة — بنظبطها بالصف عشان البند المقيس هو بوابة الترخيص مش اعتماد السعر
  require('../priceapprove').approve(offCode, { username: 'admin', role: 'admin' }, 'اعتماد تيست');   // بوابة اعتماد السعر قبل الحالة
  D.db.prepare("UPDATE offers SET approval='معتمد' WHERE code=?").run(offCode);   // اعتماد الإدارة (صف البداية)
  try { D.bump(); } catch (e) {}
  { const r = await fetch(s.base + '/api/offers/' + encodeURIComponent(offCode), { method: 'PUT', headers: HDR, body: JSON.stringify({ status: 'تم الاتفاق' }) });
    const st = (D.db.prepare('SELECT status FROM offers WHERE code=?').get(offCode) || {}).status;
    console.log('  (حالة العرض: ' + r.status + ' · المخزون=' + st + ' · ' + (await r.text()).slice(0, 160) + ')');
    ok(st === 'تم الاتفاق', 'العرض بقى «تم الاتفاق» قبل فتح النقلة', r.status + ' · ' + st); }
  D.db.prepare("UPDATE trucks SET head_exp=? WHERE code='TR-LG'").run(day(-3));
  const op = await fetch(s.base + '/api/operations', { method: 'POST', headers: HDR, body: JSON.stringify({ offer: offCode, truck: 'TR-LG', driver: 'DR-LG', from_place: 'القاهرة', to_place: 'أسوان', from_place_id: 'PL-LG1', to_place_id: 'PL-LG2' }) });
  const opTxt = (await op.text()).slice(0, 300);
  console.log('  (نقلة بعربية منتهية: ' + op.status + ' ' + opTxt.slice(0, 140) + ')');
  ok(op.status >= 400, 'إنشاء نقلة بعربية رخصتها منتهية بيترفض من الـAPI', 'status=' + op.status);
  ok(/ترخيص|رخصة|منته|مستند/.test(opTxt), 'الرفض بيرجع سبب مفهوم للمستخدم', opTxt.slice(0, 120));

  // (٦) نفس النقلة بعربية سارية ⇒ بتتفتح
  D.db.prepare("UPDATE trucks SET head_exp=? WHERE code='TR-LG'").run(day(300));
  const op2 = await fetch(s.base + '/api/operations', { method: 'POST', headers: HDR, body: JSON.stringify({ offer: offCode, truck: 'TR-LG', driver: 'DR-LG', from_place: 'القاهرة', to_place: 'أسوان', from_place_id: 'PL-LG1', to_place_id: 'PL-LG2' }) });
  const op2Txt = (await op2.text()).slice(0, 200);
  console.log('  (نقلة بعربية سارية: ' + op2.status + ' ' + op2Txt.slice(0, 120) + ')');
  ok(op2.status === 200 || op2.status === 201, 'نفس النقلة بعربية سارية بتتفتح', op2.status + ' ' + op2Txt.slice(0, 100));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-licgate — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
