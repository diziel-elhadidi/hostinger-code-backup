'use strict';
// ============================================================================
// test/debt-warning-after-launch.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ١٥)
//   «تحذير مديونية لعميل الآجل لما يعدّي حده — بعد الإطلاق».
//   البند حالته «محتاج إثبات»: الحالة محسوبة على السيرفر والعميل بيشوفها، والناقص
//   كان الدليل. الفحص هنا على الأرقام الحقيقية: قيد فاتورة على العميل ⇒ رصيد ⇒
//   نسبة من الحد ⇒ حالة، والعميل بياخد الحالة من الـAPI مش بيحسبها في الشاشة.
//   node test/debt-warning-after-launch.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('debt-warning');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };

(async () => {
  const today = H.D.now().slice(0, 10);
  // عميل تعدّى حده (٥٠٠٠ على حد ١٠٠٠) · عميل داخل حده (٥٠٠٠ على ١٠٠٠٠٠) · عميل على وش الحد
  H.ins('parties', { code: 'CL-OVER', name: 'عميل متجاوز', type: 'عميل شركة', status: 'نشط', approval: 'معتمد', credit_limit: 1000, credit_days: 30 });
  H.ins('parties', { code: 'CL-SAFE', name: 'عميل آمن', type: 'عميل شركة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, credit_days: 30 });
  H.ins('parties', { code: 'CL-NEAR', name: 'عميل على الحد', type: 'عميل شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5500, credit_days: 30 });
  H.ins('trucks', { code: 'TRK-DW', head_plate: 'ص ل ن 3', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  // الرصيد المستحق بيتكوّن من نقلات مسلّمة (مش من عمود في جدول الأطراف)
  for (const c of ['CL-OVER', 'CL-SAFE', 'CL-NEAR']) {
    H.ins('offers', { code: 'OF-' + c, client: c, status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
    H.ins('operations', { code: 'OP-' + c, offer: 'OF-' + c, client: c, status: 'تم التسليم', truck: 'TRK-DW', driver: 'DR-DW', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 5000, c_cur: 'EGP' });
  }
  H.D.bump();

  const mk = (name, party) => H.sess(H.user(name, 'portal', { party, perms: JSON.stringify({ accounts: true }) }));
  const ckOver = mk('dw_over', 'CL-OVER');
  const ckSafe = mk('dw_safe', 'CL-SAFE');
  const ckNear = mk('dw_near', 'CL-NEAR');

  // ١) المتجاوز: الحالة «تجاوز الحد» والرصيد فعلاً فوق الحد
  const r1 = await H.call('GET', '/api/portal/credit-limit', { cookie: ckOver, headers: CH });
  ok(r1.status === 200, '١) العميل بيقرا حالته من الـAPI', r1.status + ' ' + String(r1.body).slice(0, 140));
  const j1 = r1.json || {};
  ok(Number(j1.limit) === 1000, '١) الحد زي ما هو', j1.limit);
  ok(Number(j1.balance) >= 5000, '١) والرصيد المستحق انبنى من النقلة (٥٠٠٠ + الإداري)', j1.balance);
  ok(Number(j1.balance) > Number(j1.limit), '١) والرصيد فعلاً فوق الحد', JSON.stringify([j1.balance, j1.limit]));
  ok(String(j1.status) === 'تجاوز الحد', '١) والحالة «تجاوز الحد» — تحذير المديونية', j1.status);

  // ٢) داخل الحد: مفيش تحذير
  const j2 = (await H.call('GET', '/api/portal/credit-limit', { cookie: ckSafe, headers: CH })).json || {};
  ok(String(j2.status) !== 'تجاوز الحد', '٢) داخل الحد: مفيش تحذير تجاوز', j2.status);
  ok(Number(j2.balance) === Number(j1.balance) && Number(j2.limit) === 100000, '٢) ونفس الرصيد بحد أكبر', JSON.stringify([j2.balance, j2.limit]));

  // ٣) على وش الحد: تحذير قبل التجاوز (مش صمت لحد ما يعدّي)
  const j3 = (await H.call('GET', '/api/portal/credit-limit', { cookie: ckNear, headers: CH })).json || {};
  ok(String(j3.status) === 'تحذير', '٣) قرب الحد ⇒ «تحذير» قبل التجاوز', j3.status);

  // ٤) التحذير مش منع: المسار ٢٠٠ في الحالتين، والمنع مكانه بوابة الائتمان مش الشاشة
  ok(r1.status === 200, '٤) التحذير مايمنعش القراءة', r1.status);
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const iBox = APP.indexOf("api('portal/credit-limit')");
  ok(iBox > -1, '٤) بنيوي: العميل بياخد الحالة من الـAPI', 'app.js');
  const seg = APP.slice(iBox, iBox + 1800);
  ok(/const over = cr\.status === 'تجاوز الحد'/.test(seg), '٤) بنيوي: الشاشة بتعتمد على الحالة الجاية من السيرفر', 'status');
  ok(/over \? 'err' : ''/.test(seg), '٤) بنيوي: والحالة بتتعرض بتحذير بصري', 'err class');
  ok(APP.indexOf("row('الرصيد المستحق'") > -1 && APP.indexOf("row('الحد الائتماني'") > -1, '٤) بنيوي: الرصيد والحد معروضين للعميل', 'rows');
  ok(!/credit_limit\s*[*/+-]/.test(seg) && !/balance\s*[*/]\s*limit/.test(seg), '٤) بنيوي: مفيش حساب نسبة في الشاشة (الحالة من السيرفر)', 'no math');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
