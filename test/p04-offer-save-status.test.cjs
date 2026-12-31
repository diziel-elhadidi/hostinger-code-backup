'use strict';
// P04 · OFFER-SAVE-SILENT-FAIL — «حفظ» في فورم العرض مش بيحفظ تغيير الحالة ومفيش رسالة خطأ.
// القياس: تغيير حالة العرض من الـAPI الحقيقي وقراءة اللي اتخزن فعلًا.
// ملاحظة (٣١ ديسمبر ٢٠٢٦): شروط السداد ووسيلتها بقوا إجباريين على العرض (بند 2241)،
// فصف البداية هنا بيتزرع بيهم — البند اللي بنقيسه هو حفظ تغيير الحالة، مش الإجبار.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04offersave');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,created_at,updated_at) VALUES('CL-OS','عميل حفظ العرض','عميل','01000001414',500000,30,?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,approval,pay_terms,pay_method,created_at,updated_at) VALUES('OF-OS','2026-12-31','CL-OS','القاهرة','أسوان','جاف',20,'طن','بالوزن',20,5000,'جديد',NULL,'immediate','كاش',?,?)").run(now, now);

  const put = async (b) => { const r = await fetch(s.base + '/api/offers/OF-OS', { method: 'PUT', headers: { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app', 'x-edit-reason': 'P04 status check' }, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 160) }; };

  const r1 = await put({ status: 'مرسل للعميل' });
  const row1 = s.D.db.prepare("SELECT status FROM offers WHERE code='OF-OS'").get();
  console.log('  (جديد ← مرسل للعميل: ' + r1.st + ' ' + r1.t.slice(0, 130) + ' · المخزون=' + row1.status + ')');
  ok(r1.st === 200 && row1.status === 'مرسل للعميل', 'تغيير الحالة اتحفظ فعلًا', 'status=' + row1.status + ' api=' + r1.st);

  const r2 = await put({ status: 'تفاوض' });
  const row2 = s.D.db.prepare("SELECT status FROM offers WHERE code='OF-OS'").get();
  console.log('  (← تفاوض: ' + r2.st + ' · المخزون=' + row2.status + ')');
  ok(r2.st === 200 && row2.status === 'تفاوض', 'تغيير تاني اتحفظ', 'status=' + row2.status);

  // حالة غير صالحة: لازم تترفض برسالة، مش تفشل في صمت
  const r3 = await put({ status: 'حالة-وهمية' });
  const row3 = s.D.db.prepare("SELECT status FROM offers WHERE code='OF-OS'").get();
  console.log('  (حالة غلط: ' + r3.st + ' ' + r3.t.slice(0, 90) + ' · المخزون=' + row3.status + ')');
  ok(r3.st === 400 && row3.status === 'تفاوض', 'حالة غير صالحة مرفوضة برسالة والحالة ما اتغيّرتش', 'status=' + r3.st + ' stored=' + row3.status);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-offersave — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
