'use strict';
// ============================================================================
// test/lists-cargo-kinds-qty-units-incomplete.test.js (٢٨ ديسمبر ٢٠٢٦)
//   بند LISTS-CARGO-KINDS-QTY-UNITS-INCOMPLETE — قوايم الأعمال ناقصة.
//   العيب الحقيقي: /api/public كان بيرجّع cargo_kinds وqty_units من الإعدادات بس،
//   ولما الإعدادات فاضية كان بيرجّع **[]** — يعني التطبيقات بتاخد قوايم فاضية.
//   وكمان qty_units الافتراضي كان يوم/شهر بس (وحدات القياس اللي i18n معرّفها غايبة).
//   التيست بيقيس رد /api/public الحقيقي + إن تعديل الإعدادات بيكسب الافتراضي.
//   node test/lists-cargo-kinds-qty-units-incomplete.test.js
// ============================================================================
const H = require('./_evharness').boot('lists-cargo');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  // ١) من غير أي إعداد: القوايم الافتراضية لازم توصل للتطبيقات
  const r1 = await H.call('GET', '/api/public');
  ok(r1.status === 200, '١) /api/public ٢٠٠', r1.status);
  const j = r1.json || {};
  const ck = j.cargo_kinds || [];
  ok(ck.length >= 5, '١) cargo_kinds مش فاضية', JSON.stringify(ck));
  ok(ck.indexOf('حاويات') > -1, '١) فيها حاويات', JSON.stringify(ck));
  ok(ck.indexOf('معدات') > -1, '١) فيها معدات', JSON.stringify(ck));
  const qu = j.qty_units || [];
  ok(qu.indexOf('طن') > -1, '٢) qty_units فيها طن', JSON.stringify(qu));
  ok(qu.indexOf('متر مكعب') > -1, '٢) وفيها متر مكعب', JSON.stringify(qu));
  ok(qu.indexOf('متر طولي') > -1, '٢) وفيها متر طولي', JSON.stringify(qu));
  ok(qu.indexOf('عدد') > -1, '٢) وفيها عدد', JSON.stringify(qu));
  ok(qu.indexOf('كيلو') > -1, '٢) وفيها كيلو', JSON.stringify(qu));
  ok(qu.indexOf('يوم') > -1 && qu.indexOf('شهر') > -1, '٢) ووحدات الحساب يوم/شهر لسه موجودة', JSON.stringify(qu));

  // ٢) بنيوي (مش دليل سلوك): كل وحدة في الافتراضي لها مدخل في خريطة i18n
  const I18N_SRC = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'i18n.js'), 'utf8');
  const block = (I18N_SRC.split('qty_units: {')[1] || '').split('},')[0];
  const noPair = qu.filter((u) => block.indexOf("'" + u + "'") === -1);
  ok(noPair.length === 0, 'بنيوي: كل وحدة افتراضية لها مدخل في i18n', noPair.join(','));

  // ٣) تعديل الإعدادات بيكسب الافتراضي
  const lists = Object.assign({}, (D.getSettings() || {}).lists || {}, { cargo_kinds: ['مبرد'], qty_units: ['كرتونة'] });
  D.setSetting('lists', lists);
  const r2 = await H.call('GET', '/api/public');
  const j2 = r2.json || {};
  ok((j2.cargo_kinds || []).length === 1 && j2.cargo_kinds[0] === 'مبرد', '٣) القايمة المخصصة بتكسب (cargo_kinds)', JSON.stringify(j2.cargo_kinds));
  ok((j2.qty_units || []).length === 1 && j2.qty_units[0] === 'كرتونة', '٣) القايمة المخصصة بتكسب (qty_units)', JSON.stringify(j2.qty_units));

  // ٤) رجّع الإعدادات لافتراضي فاضي ⇒ الافتراضي يرجع تاني
  const lists2 = Object.assign({}, (D.getSettings() || {}).lists || {}); delete lists2.cargo_kinds; delete lists2.qty_units;
  D.setSetting('lists', lists2);
  const r3 = await H.call('GET', '/api/public');
  const j3 = r3.json || {};
  ok((j3.cargo_kinds || []).indexOf('حاويات') > -1, '٤) بعد مسح الإعداد رجعت الافتراضية', JSON.stringify(j3.cargo_kinds));

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
