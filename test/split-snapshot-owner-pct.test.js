'use strict';
// split-snapshot-owner-pct — الخمس نسب كلها بتتجمّد على النقلة، ونسبة المالك مش استثناء.
//   العيب اللي اتمسك (أمر main ٢ يناير ٢٠٢٧): op_split كان بيجمّد ٤ نسب ويسيب نسبة المالك،
//   فتغيير truck_pct بعد القفل بيغيّر توزيع نقلة مقفولة من غير أي أثر.
//   الضابط السالب: نغيّر الإعداد بعد القفل ⇒ الصف المقفول مايتغيّرش، والنقلة الجديدة تاخد الجديد.
// node test/split-snapshot-owner-pct.test.js
const H = require('./_evharness').boot('splitowner');
const D = H.D;
const TS = require('../tripsplit');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

try {
  H.ins('parties', { code: 'OW-CO', name: 'عميل', type: 'عميل', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-OW', head_plate: 'ط ع 11', type: 'نقل ثقيل', head_exp: '2027-06-30', insurance_exp: '2027-06-30', approval: 'معتمد', status: 'متاحة' });
  const mk = (code) => H.ins('operations', { code, client: 'OW-CO', truck: 'TR-OW', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'EGP', client_price: 103000, c_rate: 103000, qty_plan: 1, tons: 3, s_rate: 100000 });
  mk('OP-OW1'); mk('OP-OW2');
  D.bump();

  D.setSetting('truck_pct', 0.80);
  const r1 = TS.freezeRates('OP-OW1', { by: 'qa' });
  ok(!!r1 && r1.ok !== false, '١) القفل اتنفذ', JSON.stringify(r1).slice(0, 120));
  const row1 = D.db.prepare('SELECT admin_fee_pct, diesel_margin_pct, agent_commission_pct, insurance_reserve_pct, owner_pct FROM op_split WHERE operation=?').get('OP-OW1');
  ok(!!row1, '٢) صف القفل موجود');
  ok(row1 && row1.owner_pct != null, '٣) عمود نسبة المالك مليان (كان ناقص)', row1 && row1.owner_pct);
  ok(row1 && r2(row1.owner_pct) === 0.80, '٣) نسبة المالك المقفولة = ٠٫٨٠', row1 && row1.owner_pct);
  const filled = row1 ? ['admin_fee_pct', 'diesel_margin_pct', 'agent_commission_pct', 'insurance_reserve_pct', 'owner_pct'].filter((k) => row1[k] != null).length : 0;
  ok(filled === 5, '٤) الخمس نسب كلهم متخزنين في الصف', filled + '/5');

  // الضابط السالب: تغيير الإعداد بعد القفل
  D.setSetting('truck_pct', 0.70);
  const row1b = D.db.prepare('SELECT owner_pct FROM op_split WHERE operation=?').get('OP-OW1');
  ok(r2(row1b.owner_pct) === 0.80, '٥) ضابط سالب: النقلة المقفولة ما اتغيّرتش (٠٫٨٠ مش ٠٫٧٠)', row1b.owner_pct);
  const r2f = TS.freezeRates('OP-OW2', { by: 'qa' });
  const row2 = D.db.prepare('SELECT owner_pct FROM op_split WHERE operation=?').get('OP-OW2');
  ok(!!r2f && r2(row2.owner_pct) === 0.70, '٦) والنقلة اللي اتقفلت بعد التغيير خدت ٠٫٧٠', row2 && row2.owner_pct);
} catch (e) {
  fail++; console.log('✗ استثناء: ' + (e && e.message));
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
