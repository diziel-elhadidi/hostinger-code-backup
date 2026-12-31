'use strict';
// P04 · CUSTODY-RECORD-NEVER-CREATED — «السجل التلقائي للعهدة مابيتخلقش أبدًا».
// المطلوب: نقلة عليها «هل توجد عهدة قبل التحرك؟ = نعم» لازم يتخلق لها صف عهدة تلقائي (مبلغ صفر،
// مش التزام مالي)، وسطر تدقيق custody_record_auto — وإلا موظف التشغيل بيتقفل بـ«مفيش سجل عهدة ساري».
// القياس على المسار الحقيقي: POST /api/operations ثم قراءة جدول custody من القاعدة.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

(async () => {
  const s = await H.start('p04custrec');
  const D = s.D;
  const now = new Date().toISOString();
  D.setSetting('docs_gate_enforce', 'false');
  { const DS = require('../docscore'); const cur = (D.getSettings() || {}).docscore || {}; D.setSetting('docscore', Object.assign({}, cur, { gates: { trucks: { min: 0 }, drivers: { min: 0 } } })); }
  D.setSetting('credit_gate_mode', 'off');

  D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,approval,tax_no,commercial_reg,address,created_at,updated_at) VALUES('CL-CR','عميل العهدة','عميل مباشر','01000002121',500000,30,'معتمد','1-2-3','CR-2','القاهرة',?,?)").run(now, now);
  D.db.prepare("INSERT INTO trucks(code,head_plate,status,head_exp,insurance_exp,approval,created_at,updated_at) VALUES('TR-CR','ط ج ح 7','متاحة',?,?,'معتمد',?,?)").run(day(300), day(300), now, now);
  D.db.prepare("INSERT INTO drivers(code,name,license_no,national_id,license_exp,status,approval,created_at,updated_at) VALUES('DR-CR','سواق العهدة','LIC-7','29001011234568',?,'متاح','معتمد',?,?)").run(day(300), now, now);
  const ins = (e, c, k) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,stored,review,created_at) VALUES(?,?,?,?,'application/pdf',?,'معتمد',?)").run(e, c, k, 'd.pdf', 'stored/d.pdf', now);
  ins('trucks', 'TR-CR', 'رخصة عربية'); ins('trucks', 'TR-CR', 'التأمين');
  ins('drivers', 'DR-CR', 'صورة وجه'); ins('drivers', 'DR-CR', 'بطاقة / سجل تجاري'); ins('drivers', 'DR-CR', 'تأمين');
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-CR1','القاهرة','تحميل',1,?,?)").run(now, now);
  D.db.prepare("INSERT INTO places(code,name,kind,active,created_at,updated_at) VALUES('PL-CR2','أسوان','تنزيل',1,?,?)").run(now, now);

  const HDR = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
  const off = await fetch(s.base + '/api/offers', { method: 'POST', headers: HDR, body: JSON.stringify({ client: 'CL-CR', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'جاف', tons: 20, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: 5000, date: day(0), deliver_by: day(2), weigh_tol: 0.003, pay_terms: 'immediate', pay_method: 'كاش' }) });
  const offCode = (await off.json().catch(() => ({}))).code;
  require('../priceapprove').approve(offCode, { username: 'admin', role: 'admin' }, 'اعتماد تيست');
  D.db.prepare("UPDATE offers SET approval='معتمد' WHERE code=?").run(offCode);
  try { D.bump(); } catch (e) {}
  await fetch(s.base + '/api/offers/' + encodeURIComponent(offCode), { method: 'PUT', headers: HDR, body: JSON.stringify({ status: 'تم الاتفاق' }) });

  const before = D.db.prepare("SELECT COUNT(*) AS n FROM custody").get().n;
  const op = await fetch(s.base + '/api/operations', { method: 'POST', headers: HDR, body: JSON.stringify({ offer: offCode, truck: 'TR-CR', driver: 'DR-CR', from_place: 'القاهرة', to_place: 'أسوان', from_place_id: 'PL-CR1', to_place_id: 'PL-CR2', has_custody: 'نعم' }) });
  const opTxt = (await op.text()).slice(0, 200);
  console.log('  (النقلة: ' + op.status + ' ' + opTxt.slice(0, 90) + ')');
  ok(op.status === 200 || op.status === 201, 'النقلة اتفتحت', op.status + ' ' + opTxt.slice(0, 80));

  const rows = D.db.prepare("SELECT operation, side, amount, notes FROM custody ORDER BY id DESC LIMIT 3").all();
  const mine = rows.filter((r) => String(r.notes || '').includes('تلقائيًا') || Number(r.amount) === 0);
  console.log('  (صفوف العهدة: قبل=' + before + ' بعد=' + D.db.prepare("SELECT COUNT(*) AS n FROM custody").get().n + ' · ' + JSON.stringify(rows.map((r) => ({ a: r.amount, n: String(r.notes || '').slice(0, 20) }))) + ')');
  ok(mine.length > 0, 'CUSTODY-RECORD-NEVER-CREATED: سجل عهدة اتخلق تلقائيًا', JSON.stringify(mine[0] || null).slice(0, 100));
  ok(mine.every((r) => Number(r.amount) === 0), 'السجل التلقائي بمبلغ صفر (مفيش التزام مالي على حد)', JSON.stringify(mine.map((r) => r.amount)));
  const audited = (() => { try { return D.db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action='custody_record_auto'").get().n; } catch (e) { return -1; } })();
  console.log('  (سطور custody_record_auto=' + audited + ')');
  ok(audited > 0, 'سطر التدقيق custody_record_auto اتكتب', 'rows=' + audited);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-custodyrecord — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
