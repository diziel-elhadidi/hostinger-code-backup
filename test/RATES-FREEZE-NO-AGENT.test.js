'use strict';
// ============================================================================
// test/RATES-FREEZE-NO-AGENT.test.js (٣١ ديسمبر ٢٠٢٦)
//   نسب متجمّدة (snapshot) على نقلة قديمة ناقصة/صفر في agent_pct كانت بتخلي نصيب الوكيل صفر للأبد.
//   القاعدة: الصف المتجمّد ما يتغيّرش (مفيش أثر رجعي)، بس الحساب بياخد النسبة الحالية من الإعدادات
//   ويسجّل في التدقيق إنه استعمل الافتراضي.
//   node test/RATES-FREEZE-NO-AGENT.test.js
// ============================================================================
const H = require('./_evharness').boot('rates-freeze-agent');
const D = require('../db');
const TS = require('../tripsplit');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

(async () => {
  try { D.setSetting('agent_commission_pct', 0.02); } catch (e) { }
  H.ins('operations', { code: 'OP-FRZ', status: 'جاري التنفيذ' });
  H.D.bump();
  TS.ensure();

  // صف متجمّد قديم: نسبة وكيل صفر (زي ما الـsnapshot القديم سابها)
  D.db.prepare("INSERT OR REPLACE INTO op_split(operation,admin_fee_pct,diesel_margin_pct,agent_commission_pct,insurance_reserve_pct,reason,set_by,set_at) VALUES(?,?,?,?,?,?,?,?)")
    .run('OP-FRZ', 0.03, 0.07, 0, 0, 'snapshot قديم', 'snapshot-20261225', '2026-12-25T10:00:00Z');

  const r = TS.resolve('OP-FRZ');
  ok(r.source === 'trip', '١) النقلة بتقرا نسبها المتجمّدة', r.source);
  ok(+r.pct.agent_commission_pct === 0.02, '٢) الوكيل بقى ٢٪ من الإعدادات بدل الصفر', r.pct.agent_commission_pct);
  ok((r.defaulted || []).indexOf('agent_commission_pct') >= 0, '٣) ومعلّم إنه استعمل الافتراضي', JSON.stringify(r.defaulted));

  // الصف نفسه ما اتغيّرش
  const row = D.db.prepare('SELECT agent_commission_pct FROM op_split WHERE operation=?').get('OP-FRZ');
  ok(+row.agent_commission_pct === 0, '٤) الصف المتجمّد زي ما هو (مفيش أثر رجعي)', row.agent_commission_pct);

  // الحساب بيطلع وكيل مش صفر
  const c = TS.calc(10000, r.pct, 0);
  ok(r2(c.agent_commission) > 0, '٥) نصيب الوكيل في الحساب مش صفر', c.agent_commission);

  // سطر تدقيق
  TS.splitOf({ code: 'OP-FRZ', client_price: 10000, supplier_price: 8333.33 }, r);
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='operations' AND code=? AND action='split_pct_defaulted'").get('OP-FRZ');
  ok(+aud.c > 0, '٦) سطر تدقيق split_pct_defaulted اتكتب', aud.c);

  // نسبة مسجّلة صريحة (٢٪) ما تتغيّرش
  D.db.prepare("UPDATE op_split SET agent_commission_pct=0.05 WHERE operation=?").run('OP-FRZ');
  const r2v = TS.resolve('OP-FRZ');
  ok(+r2v.pct.agent_commission_pct === 0.05, '٧) النسبة المسجّلة صريحًا بتفضل زي ما هي', r2v.pct.agent_commission_pct);
  ok((r2v.defaulted || []).length === 0 || (r2v.defaulted || []).indexOf('agent_commission_pct') < 0, '٧) ومفيش افتراضي متسجل', JSON.stringify(r2v.defaulted));

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
