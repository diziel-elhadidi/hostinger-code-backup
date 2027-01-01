'use strict';
// ============================================================================
// test/TRUCK-TYPE-LIST-ONE-SOURCE-53.test.js — TRUCK-TYPE-LIST-ONE-SOURCE-53 (١ يناير ٢٠٢٧)
//   العيب: meta.DEFAULT_LISTS.truck_types كانت مكتوبة بالإيد ['جامبو','تريلا','جرار']،
//   و«جرار» السيرفر بيرفضه «مش نوع معروف» ⇒ أي طلب بيتبعت بيه بيرجع ٤٠٠ (أصل TRUCK-TYPE-SENDS-LOCAL-52).
//   الفحص: القايمة الافتراضية = نفس قايمة typecode (اللي trucktype.assert بيقبلها) — كل قيمة فيها
//   السيرفر بيقبلها، ومفيش قيمة مكرّرة، والعميل بيشوف نسخة منها بعد حارس clienttrucktypes.
//   التشغيل: node test/TRUCK-TYPE-LIST-ONE-SOURCE-53.test.js
// ============================================================================
const M = require('../meta');
const TT = require('../trucktype');
const TC = require('../typecode');
const CTT = require('../clienttrucktypes');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const list = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.truck_types) || [];

ok(list.length > 0, '١) القايمة الافتراضية مش فاضية', list);
ok(JSON.stringify(list) === JSON.stringify(TT.allowedLabels()), '٢) القايمة = نفس قايمة typecode (مصدر واحد)', list);
ok(list.every((v) => TT.check(v).ok), '٣) كل قيمة في القايمة السيرفر بيقبلها (trucktype.check)', list.filter((v) => !TT.check(v).ok));
ok(list.includes('جرار') && TT.check('جرار').ok, '٤) «جرار» في القايمة وبكود معروف (jarar)', list);
ok(new Set(list).size === list.length, '٥) مفيش قيمة مكرّرة', list);

const client = CTT.clientTruckTypes(list);
ok(client.length === 8, '٦) العميل بيشوف ٨ أنواع (قرار محمد ١ يناير: الأربعة يتشالوا · جرار تفضل · دينا تتشال)', client);
ok(client.every((v) => TT.check(v).ok && !CTT.hiddenIn(v)), '٧) كل اللي بيشوفه العميل مقبول عند السيرفر ومش ممنوع', client);
ok(JSON.stringify(CTT.APPROVED_TRUCK_TYPES) === JSON.stringify(list), '٨) رسالة الرفض بتسرد نفس القايمة (مفيش قايمة تانية)', CTT.APPROVED_TRUCK_TYPES);

// كل كود في typecode ليه تسمية بترجع لنفس الكود — يعني القايمة والتحقق مايفترقوش
const bad = Object.keys(TC.LABELS).filter((c) => TC.codeOf(TC.LABELS[c]) !== c);
ok(bad.length === 0, '٩) كل تسمية في القايمة بترجع لكودها في التحقق', bad);

console.log('\nTRUCK-TYPE-LIST-ONE-SOURCE-53: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
