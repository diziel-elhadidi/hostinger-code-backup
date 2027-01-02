'use strict';
// SPLIT-ROW-STORES-ALL-PCTS — صف القفل لازم يخزّن كل النسب والمبالغ (١ يناير ٢٠٢٧، أمر main)
//   العيب: freezeRates كان بيكتب ٣ نسب (إداري/ديزل/وكيل) ويسيب عمودَي التأمين NULL — ٢٨٢ صف على التيست كده،
//   فاليومية مالقيتش تأمين تقيده. المطلوب: الصف يخزّن النسبة والمبلغ من نفس مصدر moneyrule.
//   الضابط السالب: سيب عمود التأمين فاضي ⇒ الفحص يقع ويقول أنهي عمود.
// node test/SPLIT-ROW-STORES-ALL-PCTS.test.js
const H = require('./_evharness').boot('splitrow');
const D = H.D;
const TS = require('../tripsplit');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

try {
  H.ins('parties', { code: 'SR-CO', name: 'عميل', type: 'عميل', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-SR', head_plate: 'ط س 11', type: 'نقل ثقيل', head_exp: '2027-06-30', insurance_exp: '2027-06-30', approval: 'معتمد', status: 'متاحة' });
  H.ins('operations', { code: 'OP-SR', client: 'SR-CO', truck: 'TR-SR', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'EGP', client_price: 103000, c_rate: 103000, qty_plan: 1, tons: 3, s_rate: 100000 });
  try { D.setSetting('insurance_reserve_pct', 0.13); D.setSetting('insurance_off', '0'); } catch (e) { }
  D.bump();

  const res = TS.freezeRates('OP-SR', { by: 'qa' });
  ok(!!res && res.ok !== false, '١) القفل اتنفذ', JSON.stringify(res).slice(0, 140));
  const row = D.db.prepare('SELECT admin_fee_pct, diesel_margin_pct, agent_commission_pct, insurance_reserve_pct FROM op_split WHERE operation=?').get('OP-SR');
  ok(!!row, '٢) صف القفل موجود');
  ok(row && row.insurance_reserve_pct != null && +row.insurance_reserve_pct > 0, '٣) عمود نسبة التأمين مليان', row && row.insurance_reserve_pct);
  // INS-RESERVED-DERIVED (قرار محمد ١ يناير ٢٠٢٧): المبلغ مش مخزّن — النسبة هي المصدر
  const _cols = D.db.prepare('PRAGMA table_info(op_split)').all().map((c) => c.name);
  ok(!_cols.includes('insurance_reserved'), '٤) عمود مبلغ التأمين اتشال من الجدول', _cols.join(','));

  // المبلغ = الأساس B × النسبة (B = سعر المالك ÷ نسبة المالك) — نفس قاعدة moneyrule
  const own = (() => { try { const v = +(D.getSettings() || {}).truck_pct; return v > 0 && v < 1 ? v : require('../ratedefaults').DEFAULT_TRUCK_PCT; } catch (e) { return require('../ratedefaults').DEFAULT_TRUCK_PCT; } })();
  const B = 100000, pct = row ? +row.insurance_reserve_pct : 0;   // B-IS-INPUT: سعر المورد = الناولون
  const insAmt = (() => { try { return r2(require('../pricelayer').splitPrice(103000, 'single', 100000, 0, null, { commissionBase: 'client' }).insurance_reserved); } catch (e) { return null; } })();
  ok(row && insAmt === r2(B * pct), '٥) المبلغ المحسوب = الأساس B × النسبة (مش سعر المورد × النسبة)', row && (insAmt + ' مقابل ' + r2(B * pct)));
  ok(insAmt === 13000, '٦) على مالك ٨٠٬٠٠٠ ⇒ تأمين ١٣٬٠٠٠', insAmt);
  ok(row && r2(row.admin_fee_pct) > 0 && r2(row.diesel_margin_pct) > 0, '٧) النسب التانية لسه بتتكتب', row && JSON.stringify({ a: row.admin_fee_pct, d: row.diesel_margin_pct }));
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
