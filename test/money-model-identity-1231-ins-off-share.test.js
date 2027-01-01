'use strict';
// ============================================================================
// money-model-identity-1231 × ins_off_share — الهوية على القيم التلاتة + إعادة الحساب بتطلع نفس الرقم.
//   الخطر اللي بيتقاس (مراجعة مستقلة، ١ يناير ٢٠٢٧): موديل التوزيع اتغيّر جوهريًا (التأمين ممكن يروح
//   للمالك أو للعميل بدل ديزل)، فممكن نقلة قديمة ترجع رقم مختلف لو اتعاد حسابها.
//   التيست الأصلي `money-model-identity-1231` مابيغطيش `ins_off_share` خالص (صفر ذكر) — ده اللي بيغطيه.
//   node test/money-model-identity-1231-ins-off-share.test.js
// ============================================================================
const path = require('node:path');
const MR = require(path.join(__dirname, '..', 'moneyrule.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const CFG = (share) => ({ owner: 0.8, diesel: 0.08, admin: 0.03, ins_reserve: 0.13, agent: 0.02, vat: 0.14, ins_off: true, ins_mode: 'percent', ins_off_share: share });
const build = (share) => MR.build(48000, { hasAgent: true, cfg: CFG(share), settings: {} });   // نولون ٦٠٬٠٠٠

const shares = ['diesel', 'owner'];   // ١ يناير ٢٠٢٧: «client» اتشالت — بقت رفض صريح (تحت)

// ١) الهوية بتقفل على القيم التلاتة: مالك + ديزل + وكيل = النولون، والفاتورة = النولون + الإداري
for (const s of shares) {
  const d = build(s);
  ok(d.closes === true, '(' + s + ') الفاتورة مقفولة (closes=true)', d.closes);
  ok(r2(d.owner + d.diesel + d.agent) === r2(d.pre_vat), '(' + s + ') مالك + ديزل + وكيل = اللي العميل بيدفعه', { sum: r2(d.owner + d.diesel + d.agent), pre: d.pre_vat });
  ok(r2(d.client_price + d.admin) === r2(d.pre_vat), '(' + s + ') العميل + الإداري = قبل الضريبة', { pre: d.pre_vat, calc: r2(d.client_price + d.admin) });
  ok(r2(d.commission_net + d.admin) === r2(d.diesel), '(' + s + ') صافي ديزل + الإداري = ديزل', { net: d.commission_net, admin: d.admin, diesel: d.diesel });
}

// ٢) الأرقام المعتمدة للقيمتين المتفق عليهم (قرار محمد ١ يناير ٢٠٢٧: العميل ١٠٣٪ دايمًا)
{ const d = build('diesel');
  ok(d.owner === 48000 && d.diesel === 12840 && d.commission_net === 11040, '(diesel) مالك ٤٨٬٠٠٠ · ديزل ١٢٬٨٤٠ · صافي ١١٬٠٤٠ (فيه ٢٤٠ فرق عمولة الوكيل)', { o: d.owner, dz: d.diesel, n: d.commission_net });
  ok(d.pre_vat === 61800, '(diesel) العميل بيدفع ٦١٬٨٠٠ (١٠٣٪)', d.pre_vat); }
{ const o = build('owner');
  ok(o.owner === 55800 && o.diesel === 4884 && o.commission_net === 3084, '(owner) مالك ٥٥٬٨٠٠ · ديزل ٤٬٨٨٤ · صافي ٣٬٠٨٤ (٨٤ فرق عمولة الوكيل)', { o: o.owner, dz: o.diesel, n: o.commission_net });
  ok(o.pre_vat === 61800, '(owner) العميل بيدفع ٦١٬٨٠٠ (١٠٣٪)', o.pre_vat); }
{ const c = build('client');
  // ١ يناير ٢٠٢٧ (قرار محمد عبر main): القيمة «client» اتشالت نهائيًا — العميل بيدفع ١٠٣٪ في كل الحالات.
  //   اللي كان بيحصل قبل القرار (مسجّل للمرجع): العميل ٥٤٬٠٠٠ = ٩٠٪ والفرق ٧٬٨٠٠ (سطر التأمين ١٣٪)
  //   كان بيختفي من غير ما يروح لمالك ولا ديزل. دلوقتي الرفض صريح بكود ورسالة ومن غير أي رقم.
  ok(c.ok === false && c.code === 'INS_OFF_SHARE_CLIENT_REMOVED', '(client) القيمة اتشالت ⇒ رفض بكود INS_OFF_SHARE_CLIENT_REMOVED', { ok: c.ok, code: c.code });
  ok(c.pre_vat === undefined && c.owner === undefined && c.client_price === undefined, '(client) ومفيش أرقام في نتيجة الرفض', Object.keys(c)); }

// ٣) إعادة حساب نفس النقلة بنفس المدخلات ⇒ نفس الرقم بالظبط (مفيش انحراف مع الوقت/الحالة)
for (const s of shares) {
  const a = JSON.stringify(build(s)); const b = JSON.stringify(build(s));
  ok(a === b, '(' + s + ') إعادة الحساب بنفس المدخلات طلعت نفس الرقم بالحرف', null);
}
// ونفس المدخلات بعد حساب قيمة تانية — الترتيب مابيأثرش
{ const first = JSON.stringify(build('diesel')); build('owner'); build('client'); const again = JSON.stringify(build('diesel'));
  ok(first === again, 'إعادة حساب diesel بعد حساب القيمتين التانيتين — نفس الرقم', null); }

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
