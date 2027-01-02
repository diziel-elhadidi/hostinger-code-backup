'use strict';
// ============================================================================
// INSURANCE-PREMIUM-PER-TRIP-0102 — ٢ يناير ٢٠٢٧
//   قرار محمد ٢٨ ديسمبر: «قسط التأمين المتسجل على النقلة بيحل محل الـ١٣٪، وبيتخصم من العربية».
//   قبل كده: القسط المتسجل مكانش بيوصل للقاعدة خالص — التأمين دايمًا نسبة من سعر العميل.
//   التيست بيرفض/يقبل ويثبت كل رقم بالحرف (مش «بيرجع ٢٠٠»).
//   وحدة (مش راوت) — DATA_DIR معزول.
// ============================================================================
const MR = require('../moneyrule');
const c = MR.cfgFromDb({});
const mk = (o) => Object.assign({}, c, o);

let pass = 0, fail = 0;
const ok = (l, a, b) => { if (Number(a) !== Number(b)) { fail++; console.log('✗ ' + l + ' — متوقع ' + b + ' · طلع ' + a); } else { pass++; console.log('✓ ' + l); } };
const eq = (l, cond, x) => { if (!cond) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// الأساس: ناولون ١٠٬٠٠٠ · إعدادات افتراضية (مالك ٨٠٪ · إداري ٣٪ · وكيل ٢٪ · تأمين ١٣٪ · ضريبة ١٤٪)
const base = MR.build(10000, { cfg: c });
eq('٠) الأساس شغال', base.ok === true && base.model === 'm436', base.code);
ok('٠) سعر العميل ١٠٬٣٠٠', base.client_price, 10300);
ok('٠) التأمين ١٣٪ = ١٬٣٣٩', base.insurance_reserve, 1339);

// ---------- الحالة الحالية (التأمين على ديزل — قرار ٢ يناير CLIENT103) ----------
const d13 = MR.build(10000, { cfg: c, insFrom: 'diesel' });
ok('١) ١٣٪ من ديزل ⇒ ديزل ٨٠١', d13.diesel, 801);
ok('١) ١٣٪ من ديزل ⇒ العربية ٨٬٠٠٠', d13.owner, 8000);

// ---------- القسط المتسجل ----------
const d500 = MR.build(10000, { cfg: c, insFrom: 'diesel', ins_premium: 500 });
ok('٢) قسط ٥٠٠ ⇒ التأمين ٥٠٠ (مش ١٬٣٣٩ + ٥٠٠)', d500.insurance_reserve, 500);
ok('٢) قسط ٥٠٠ ⇒ ديزل ١٬٦٤٠', d500.diesel, 1640);
ok('٢) قسط ٥٠٠ ⇒ سعر العميل ما اتغيّرش ١٠٬٣٠٠', d500.client_price, 10300);

const d1339 = MR.build(10000, { cfg: c, insFrom: 'diesel', ins_premium: 1339 });
ok('٣) قسط ١٬٣٣٩ = نفس ١٣٪ ⇒ ديزل ٨٠١', d1339.diesel, 801);

const d0 = MR.build(10000, { cfg: c, insFrom: 'diesel', ins_premium: 0 });
ok('٤) قسط ٠ ⇒ التأمين ٠', d0.insurance_reserve, 0);
ok('٤) قسط ٠ ⇒ ديزل ٢٬١٤٠', d0.diesel, 2140);

const d2000 = MR.build(10000, { cfg: c, insFrom: 'diesel', ins_premium: 2000 });
ok('٥) قسط ٢٬٠٠٠ ⇒ التأمين ٢٬٠٠٠', d2000.insurance_reserve, 2000);
ok('٥) قسط ٢٬٠٠٠ ⇒ ديزل ١٤٠ (مش رفض)', d2000.diesel, 140);

// ---------- التأمين على العربية (قرار ٢٨ ديسمبر) ----------
const o13 = MR.build(10000, { cfg: c, insFrom: 'owner' });
ok('٦) ١٣٪ من العربية ⇒ العربية ٦٬٦٦١', o13.owner, 6661);
ok('٦) ١٣٪ من العربية ⇒ ديزل ٢٬١٤٠', o13.diesel, 2140);
const o500 = MR.build(10000, { cfg: c, insFrom: 'owner', ins_premium: 500 });
ok('٧) قسط ٥٠٠ من العربية ⇒ العربية ٧٬٥٠٠', o500.owner, 7500);
ok('٧) قسط ٥٠٠ من العربية ⇒ ديزل ٢٬١٤٠ (مابيتأثرش)', o500.diesel, 2140);
const o2000 = MR.build(10000, { cfg: c, insFrom: 'owner', ins_premium: 2000 });
ok('٨) قسط ٢٬٠٠٠ من العربية ⇒ العربية ٦٬٠٠٠', o2000.owner, 6000);
ok('٨) قسط ٢٬٠٠٠ من العربية ⇒ ديزل ٢٬١٤٠', o2000.diesel, 2140);

// ---------- مفيش قسط ⇒ النسبة زي ما هي ----------
const none = MR.build(10000, { cfg: c, ins_premium: null });
ok('٩) مفيش قسط ⇒ التأمين رجع ١٣٪ = ١٬٣٣٩', none.insurance_reserve, 1339);
const empty = MR.build(10000, { cfg: c, ins_premium: '' });
ok('٩) قسط فاضي «» ⇒ ١٣٪ = ١٬٣٣٩', empty.insurance_reserve, 1339);

// ---------- السالب والمش رقم ⇒ رفض ٤٠٠ ----------
const neg = MR.build(10000, { cfg: c, ins_premium: -500 });
eq('١٠) قسط سالب ⇒ رفض', neg.ok === false && neg.code === 'BAD_INS_PREMIUM' && neg.status === 400, neg);
eq('١٠) رسالة الرفض بتقول القيمة', /-500/.test(String(neg.message || '')), neg.message);
const bad = MR.build(10000, { cfg: c, ins_premium: 'مش رقم' });
eq('١١) قسط مش رقم ⇒ رفض', bad.ok === false && bad.code === 'BAD_INS_PREMIUM' && bad.status === 400, bad);

// ---------- المجموع بيقفل في كل الحالات ----------
for (const [n, b] of [['13%', d13], ['500', d500], ['0', d0], ['2000', d2000], ['owner 500', o500]]) {
  eq('١٢) المجموع بيقفل — ' + n, b.closes === true && b.deviation === 0, { closes: b.closes, dev: b.deviation });
}

console.log('\nINSURANCE-PREMIUM-PER-TRIP-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
