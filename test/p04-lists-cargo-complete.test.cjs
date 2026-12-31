'use strict';
// P04 · LISTS-CARGO-KINDS-QTY-UNITS-INCOMPLETE — قوايم الأعمال ناقصة (أنواع البضاعة/الوحدات).
// القياس: قراءة القوايم من الـAPI الحقيقي (نفس اللي الشاشات بتقرا منه) وعدّها.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04lists');
  const metaR = await fetch(s.base + '/api/meta', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const _mj = await metaR.json().catch(() => ({}));
  const m = _mj.meta || _mj || {};
  console.log('  (مفاتيح meta: ' + Object.keys(m).slice(0, 30).join(',') + ')');
  const L = m.lists || {};

  console.log('  (مفاتيح القوايم: ' + Object.keys(L).slice(0, 40).join(',') + ')');
  const cargo = L.cargo_kinds || L.cargo || [];
  const units = L.price_units || L.qty_units || [];
  console.log('  (cargo_kinds: ' + JSON.stringify(cargo.slice(0, 8)) + ' · count=' + cargo.length + ')');
  console.log('  (price_units: ' + JSON.stringify(units.slice(0, 8)) + ' · count=' + units.length + ')');

  ok(Array.isArray(cargo) && cargo.length >= 5, 'قايمة أنواع البضاعة فيها ٥ أنواع على الأقل', 'count=' + cargo.length);
  const wanted = ['حاويات', 'معدات'];   // اللي البند قال إنهم ناقصين
  const missing = wanted.filter(w => !cargo.some(c => String(c).includes(w)));
  ok(missing.length === 0, 'الأنواع اللي البند قال إنها ناقصة موجودة (حاويات · معدات)', 'ناقص: ' + JSON.stringify(missing));
  ok(Array.isArray(units) && units.length >= 3, 'قايمة وحدات الحساب فيها ٣ وحدات على الأقل', 'count=' + units.length);

  // نفس القوايم من قاعدة البيانات (مصدر الشاشات)
  const D = require('../db');
  let rows = [];
  try { rows = D.db.prepare('SELECT code,name_ar FROM cargo_types WHERE active=1').all(); } catch (e) { }
  console.log('  (cargo_types في القاعدة: ' + rows.length + ' · ' + JSON.stringify(rows.slice(0, 6).map(r => r.name_ar)) + ')');
  ok(rows.length >= 5, 'أنواع البضاعة مزروعة في القاعدة', 'count=' + rows.length);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-lists — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
