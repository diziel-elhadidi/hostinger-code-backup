'use strict';
/* UJ-LOAD-23 (شق الصفحة العامة) — التحقق العام على السيرفر الحقيقي في-العملية.
   البوليصة المطبوعة بتقول للعميل «افتح diziel.app/verify واكتب الرقم» — التيست بيثبت إن المسار ده شغال:
     · /verify/<كود>      = ٢٠٠ وبيرجّع رقم البوليصة، وبلا أي بيانات مالية
     · /verify/<كود غلط>  = ٤٠٤ «البوليصة غير موجودة بهذا الكود»
     · /b/<كود>           = مسار الـQR القديم لسه شغال زي ما هو
   ملاحظة (main 2026-12-21): صفحة التحقق العامة بتاعة وكيل تاني (bolv-23) — الصفحة نفسها بتتنزل من فرعه.
   التيست ده بيقيس المسار على السيرفر، ولو الصفحة لسه مش موجودة على الفرع اللي بنشتغل عليه بيطلع SKIP صريح
   (مش فشل)، وبيشتغل بكامل تأكيداته أول ما الصفحة تتنزل.
*/
const H = require('./_harness');
H.prepare('ujload23page');
const D = require('../db');
const B = require('../bol');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', tax: '100-200-300' }, receiver: { name: 'مصنع الإسكندرية' }, broker: { name: 'ديزل' }, operator: { name: 'ناقل معتمد' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' } },
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14, commission: 3000 },
  delivery: {},
};

(async () => {
  const OP = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'qa23p');
  const bol = B.issue({ opCode: OP, woCode: 'WO-9401', snapshot: SNAP, isTest: true }, 'qa23p');
  const { server } = require('../server');
  // ENV-BLOCKS-LOCALHOST: الصندوق بيمنع الاتصال على 127.0.0.1 (listen بينجح وconnect بيترفض).
  // الـSKIP مش فشل — كان بيخرج ١ فالران كان بيحسبه FAIL. بيخرج ٠ وبيتطبع بالاسم عشان يفضل ظاهر.
  if (!(await require('./_loopback').available())) { console.log(require('./_loopback').skipMsg('صفحة التحقق')); process.exit(2); }
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async (p) => { const r = await fetch(base + p, { redirect: 'manual' }); return { status: r.status, html: await r.text(), headers: r.headers }; };

  const qr = await get('/b/' + bol.verify_code);
  ok(qr.status === 200 && qr.html.indexOf(bol.bol_no) >= 0, 'مسار الـQR القديم /b/<كود> شغال وبيرجّع رقم البوليصة', qr.status);

  const probe = await get('/verify');
  if (probe.status === 404) {
    server.close();
    console.log('FAIL(بيئة): صفحة /verify العامة مش موجودة على الفرع ده (بتتنزل من فرع bolv-23) — التيست مش قادر يقيس');
    process.exit(1);
  }
  ok(probe.status === 200, '/verify = ٢٠٠ (صفحة التحقق العامة موجودة)', probe.status);
  ok(/<input|type=["']text|type=["']search/i.test(probe.html), 'وفيها خانة يكتب فيها العميل الكود');

  const good = await get('/verify/' + bol.verify_code);
  ok(good.status === 200 && good.html.indexOf(bol.bol_no) >= 0, '/verify/<كود صحيح> = ٢٠٠ وبعرض رقم البوليصة', good.status);
  ok(good.html.indexOf('آخر إصدار') >= 0 || good.html.indexOf('الأحدث') >= 0, 'وبيقول إنها آخر إصدار');
  ok(good.html.indexOf('نولون') < 0 && good.html.indexOf('commission') < 0 && good.html.indexOf('client_price') < 0 && good.html.indexOf('شركة الدلتا') < 0, 'ومفيش أي أرقام فلوس ولا اسم عميل على الصفحة العامة');

  const bad = await get('/verify/ZZZZ-9999');
  ok(bad.status === 404 && bad.html.indexOf('غير موجودة بهذا الكود') >= 0, '/verify/<كود غلط> = ٤٠٤ «البوليصة غير موجودة بهذا الكود»', bad.status);

  server.close();
  console.log('\nUJ-LOAD-23 (page): ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL threw: ' + (e && e.stack || e)); process.exit(1); });
