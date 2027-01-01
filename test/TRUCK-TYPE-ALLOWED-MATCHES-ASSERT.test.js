'use strict';
// ============================================================================
// test/TRUCK-TYPE-ALLOWED-MATCHES-ASSERT.test.js
// (١ يناير ٢٠٢٧ — قرار main: «جرار» ظهر في الواجهة وبرود كان بيرفضه ٤٠٠.
//  القاعدة: كل نوع بيظهر للعميل لازم السيرفر يقبله — مصدر واحد.)
//
//  ١) كل عنصر في truck_type_allowed بيعدّي trucktype.assert (يعني ٢٠٠ مش ٤٠٠)
//  ٢) «جرار» موجود ومقبول (قرار محمد: «جرار يفضل»)
//  ٣) الأكواد اللي في typecode ومش في القايمة = الممنوعون المعروفون بس (مفيش كود ضايع بالغلط)
// التشغيل: node test/TRUCK-TYPE-ALLOWED-MATCHES-ASSERT.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const TC = require('../typecode');
const TT = require('../trucktype');
const CTT = require('../clienttrucktypes');

// نفس اللي portal.js بيبعته في lists.truck_type_allowed
const allowed = CTT.clientTruckTypes(TT.allowedLabels());
ok(allowed.length > 0, '١) قايمة العميل اتولدت', allowed.length);

const rejected = allowed.filter((t) => { try { const r = TT.check(t); return !r.ok; } catch (e) { return true; } });
ok(rejected.length === 0, '٢) كل نوع معروض للعميل السيرفر بيقبله (مفيش ٤٠٠)', rejected);

ok(allowed.includes('جرار'), '٣) «جرار» في القايمة المعروضة', allowed);
ok(TT.check('جرار').ok === true, '٤) «جرار» مقبول من trucktype.assert', TT.check('جرار').why);

// الأكواد اللي في typecode ومش في القايمة = الممنوعون (HIDDEN+RETIRED) بالظبط
const shown = new Set(allowed);
const notShown = Object.keys(TC.LABELS).map((c) => TC.LABELS[c]).filter((l) => !shown.has(l));
const notBlocked = notShown.filter((l) => !CTT.hiddenIn(l));
ok(notBlocked.length === 0, '٥) كل نوع مش معروض سببه إنه ممنوع معروف (مفيش نوع ضايع بالغلط)', notBlocked);
const unusedBlock = CTT.BLOCKED.filter((w) => !notShown.some((l) => String(l).includes(w)));
ok(unusedBlock.length === 0, '٦) مفيش كلمة منع مالهاش نوع مقابل (القايمتين متطابقتين)', unusedBlock);
ok(notShown.every((l) => TC.codeOf(l)), '٧) كل نوع مخفي ليه كود معروف (مفيش نص خام)', notShown.filter((l) => !TC.codeOf(l)));

// تقرير الأكواد المقبولة من السيرفر ومش معروضة للعميل (لازم يفضل مقصود)
console.log('  تقرير: مقبول من السيرفر ومش معروض للعميل = ' + notShown.length + ' نوع: ' + notShown.join(' · '));

console.log('\nTRUCK-TYPE-ALLOWED-MATCHES-ASSERT: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
