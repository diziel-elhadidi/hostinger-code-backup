'use strict';
// test/ROAD-COST-GATED.test.cjs — ٢ يناير ٢٠٢٧
//   مصروف الطريق: الحقل موجود، والتحصيل **متوقف على amount > 0**. صفر ⇒ صفر أثر على أي رقم.
//   on_client ⇒ المبلغ يتضاف · included ⇒ سطر عرض بس من غير تغيير رقم.
const H = require('./_evharness').boot('roadcost');
let pass=0,fail=0;
const ok=(c,l,x)=>{c?(pass++,console.log('✓ '+l)):(fail++,console.log('✗ '+l+(x!==undefined?' — '+JSON.stringify(x).slice(0,220):'')));};
const P = require('../pricing');
const bad = (m)=>{ throw Object.assign(new Error(m),{code:'BAD'}); };

// ١) صفر أثر لما الحقل مقفول
const base = P.clean(P.defaults(), bad);
ok(base.road_cost && base.road_cost.on === false && base.road_cost.amount === 0, '١) الحقل موجود ومقفول بصفر', base.road_cost);

const cfg0 = Object.assign({}, base, { road_cost: { on:false, mode:'on_client', amount: 500 } });
const q = { from:'القاهرة', to:'أسيوط', tons: 30 };
const r0 = P.quote(cfg0, q, bad);
ok(r0 && r0.road_cost_applied == null, '٢) ★ مقفول (on:false) ⇒ مفيش أي تحصيل حتى لو فيه مبلغ', r0 && r0.road_cost_applied);

// ٢) on_client بمبلغ: يتضاف
const cfg1 = Object.assign({}, base, { road_cost: { on:true, mode:'on_client', amount: 500, currency:'EGP' } });
const r1 = P.quote(cfg1, q, bad);
ok(r1 && r1.road_cost_applied === 'on_client', '٣) ★ on_client بمبلغ ⇒ التحصيل اشتغل', r1 && r1.road_cost_applied);
ok(r1 && r0 && (+r1.price - +r0.price) === 500, '٤) ★ المبلغ اتضاف على السعر بالحرف', {before:r0&&r0.price, after:r1&&r1.price});
ok(r1 && (r1.lines||[]).some(l=>/مصروف الطريق/.test(l.label)), '٥) وفيه سطر في التفصيل', r1 && (r1.lines||[]).map(l=>l.label).slice(-3));

// ٣) included بمبلغ: سطر بس من غير تغيير رقم
const cfg2 = Object.assign({}, base, { road_cost: { on:true, mode:'included', amount: 500, currency:'EGP' } });
const r2 = P.quote(cfg2, q, bad);
ok(r2 && r2.road_cost_applied === 'included', '٦) ★ included ⇒ سطر عرض', r2 && r2.road_cost_applied);
ok(r2 && r0 && +r2.price === +r0.price, '٧) ★ ورقم السعر ما اتغيّرش', {before:r0&&r0.price, after:r2&&r2.price});

// ٤) مبلغ صفر مع on:true ⇒ مفيش أثر
const cfg3 = Object.assign({}, base, { road_cost: { on:true, mode:'on_client', amount: 0 } });
const r3 = P.quote(cfg3, q, bad);
ok(r3 && r3.road_cost_applied == null && +r3.price === +r0.price, '٨) ★ on:true بمبلغ صفر ⇒ صفر أثر', {applied:r3&&r3.road_cost_applied, p:r3&&r3.price});

console.log('\nROAD-COST-GATED: '+pass+' ✓ / '+fail+' ✗');
H.done(fail?new Error(fail+' فحص فشل'):null,{pass,fail});
