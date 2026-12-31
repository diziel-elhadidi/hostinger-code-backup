'use strict';
// ============================================================================
// test/SETTLE-CLOSE-REOPEN.test.js (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد: اعتماد التسوية بيقفل النقلة مالياً آليًا، وإلغاء الاعتماد **بيفتحها تاني**.
//   قفل بلا فتح = نقلة مقفولة غلط ومحدش يقدر يصلّحها.
//   التيست بيضرب الراوت الحقيقي: POST /api/operations/<كود>/unsettle
//   node test/SETTLE-CLOSE-REOPEN.test.js
// ============================================================================
const H = require('./_evharness').boot('settle-reopen');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-SR', name: 'عميل فتح', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'SP-SR', name: 'مالك فتح', type: 'مورد', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-SR', client: 'CL-SR', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 2 });
  // نقلة مقفولة مالياً بالتسوية (زي ما القفل الآلي بيسيبها)
  H.ins('operations', { code: 'OP-SR1', offer: 'OF-SR', client: 'CL-SR', supplier: 'SP-SR', status: 'مقفلة مالياً', approval: 'معتمد', start_date: today, delivery_date: today, c_rate: 10000, s_rate: 8000, c_cur: 'جنيه', s_cur: 'جنيه', settled: 'نعم', settled_by: 'محاسب', settled_at: today, closed_by: 'محاسب', closed_at: today });
  // نقلة لسه مفتوحة — للمقارنة
  H.ins('operations', { code: 'OP-SR2', offer: 'OF-SR', client: 'CL-SR', supplier: 'SP-SR', status: 'تم التسليم', approval: 'معتمد', start_date: today, delivery_date: today, c_rate: 9000, s_rate: 7000, c_cur: 'جنيه', s_cur: 'جنيه' });
  H.D.bump();
  // سطر التدقيق اللي القفل الآلي بيكتبه — هو مصدر الحالة السابقة
  try { D.audit('محاسب', 'fin_close_via_settle', 'operations', 'OP-SR1', { amount: 8000, status: 'مقفلة مالياً', prev_status: 'تم التسليم' }); } catch (e) { }

  const adm = H.sess(H.user('sr_adm', 'admin', {}));
  const acc = H.sess(H.user('sr_acc', 'accountant', {}));

  // ١) غير الأدمن مايفتحش
  const rAcc = await H.call('POST', '/api/operations/OP-SR1/unsettle', { cookie: acc, body: { reason: 'محاولة من محاسب' } });
  ok(rAcc.status === 403 || rAcc.status === 400, '١) الفتح لمدير النظام بس', rAcc.status + ' ' + String(rAcc.body).slice(0, 120));
  const stillClosed = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-SR1');
  ok(stillClosed.status === 'مقفلة مالياً', '١) والنقلة لسه مقفولة', stillClosed.status);

  // ٢) من غير سبب مرفوض
  const rNoReason = await H.call('POST', '/api/operations/OP-SR1/unsettle', { cookie: adm, body: {} });
  ok(rNoReason.status >= 400 && rNoReason.status < 500, '٢) فتح بلا سبب ⇒ مرفوض', rNoReason.status);

  // ٣) الفتح بسبب ⇒ النقلة ترجع للحالة اللي كانت قبل القفل
  const rOpen = await H.call('POST', '/api/operations/OP-SR1/unsettle', { cookie: adm, body: { reason: 'اعتماد التسوية اتعمل بالغلط' } });
  ok(rOpen.status === 200, '٣) الفتح ٢٠٠', rOpen.status + ' ' + String(rOpen.body).slice(0, 160));
  const row = D.db.prepare('SELECT status,settled,settled_by,closed_by,closed_at FROM operations WHERE code=?').get('OP-SR1');
  ok(row.settled == null, '٣) التسوية اتلغت', row.settled);
  ok(row.closed_by == null && row.closed_at == null, '٣) والقفل اتشال', row.closed_by + ' · ' + row.closed_at);
  ok(row.status === 'تم التسليم', '٣) والحالة رجعت «تم التسليم» (اللي كانت قبل القفل)', row.status);

  // ٤) سطر تدقيق للفتح
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='operations' AND code=? AND action='fin_close_via_settle_undo'").get('OP-SR1');
  ok(+aud.c > 0, '٤) سطر تدقيق fin_close_via_settle_undo', aud.c);

  // ٥) النقلة التانية ما اتأثرتش
  const other = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-SR2');
  ok(other.status === 'تم التسليم', '٥) النقلة التانية زي ما هي', other.status);

  // ٦) النقلة المفتوحة أصلاً: الفتح مبيغيّرش حاجة
  const rNoop = await H.call('POST', '/api/operations/OP-SR2/unsettle', { cookie: adm, body: { reason: 'محاولة فتح نقلة مفتوحة' } });
  ok(rNoop.status >= 400 && rNoop.status < 500, '٦) فتح نقلة مش معتمدة تسويتها ⇒ مرفوض', rNoop.status);

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
