'use strict';
// UJ-TRUCK-14 — مسار جاهزية التحرك (move-ready) اللي الشاشة بتنادي عليه.
// العيب: الشروط مكانتش مبنية في مكان واحد ولا ظاهرة من الراوت — الشاشة كانت بتدوس وتاخد خطأ.
// الإصلاح: 7890825a (movegate.js + GET /api/op-stages/<code>/move-ready). الأب: f948c12e.
// التيست بيقيس الرد نفسه: الحالة، وقايمة الشروط، والبلوكر اللي بيتغير لما السواق يتسند.
//   node test/uj-truck-14-move-ready.behavior.test.cjs
const H = require('./_evharness').boot('truck14');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const u = H.user('mv14', 'operations');
  const ck = H.sess(u);
  H.ins('operations', { code: 'OP-MV14', status: 'تم التحميل', truck: 'TR-14', driver: null, client_ok: null, is_test: 0, created_at: '2027-01-05 10:00:00' });

  const r1 = await H.call('GET', '/api/op-stages/OP-MV14/move-ready', { cookie: ck });
  ok(r1.status === 200, 'UJ-TRUCK-14: مسار جاهزية التحرك بيرد ٢٠٠', { status: r1.status, body: String(r1.body || '').slice(0, 160) });
  const b1 = r1.json || {};
  ok(Array.isArray(b1.conditions) && b1.conditions.length >= 3, 'UJ-TRUCK-14: كل الشروط ظاهرة في الرد (مش زر مخفي)', b1.conditions && b1.conditions.length);
  ok(b1.can_move === false, 'UJ-TRUCK-14: نقلة بلا سواق = مش جاهزة (can_move=false)', b1.can_move);
  const k1 = (b1.blockers || []).map((b) => b.key);
  ok(k1.includes('assign'), 'UJ-TRUCK-14: البلوكر «assign» ظاهر بسبب السواق الناقص', k1);

  // بعد ما السواق يتسند، شرط الإسناد يتحقق (مش شرط إن الرحلة تبقى جاهزة كلها)
  H.db.prepare("UPDATE operations SET driver='DR-14' WHERE code='OP-MV14'").run();
  const r2 = await H.call('GET', '/api/op-stages/OP-MV14/move-ready', { cookie: ck });
  const b2 = r2.json || {};
  const k2 = (b2.blockers || []).map((b) => b.key);
  ok(r2.status === 200 && !k2.includes('assign'), 'UJ-TRUCK-14: بعد إسناد السواق شرط الإسناد بقى متحقق', { status: r2.status, blockers: k2 });
  const assignCond = (b2.conditions || []).find((c) => c.key === 'assign');
  ok(!!assignCond && assignCond.ok === true, 'UJ-TRUCK-14: الشرط نفسه معلّم «متحقق» مش مختفي', assignCond && assignCond.ok);

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-TRUCK-14: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
