'use strict';
// ============================================================================
// INSURANCE-OFF-OWNER-0102 — قرار محمد ٢٨٢/٢٨٣/٢٨٤ (٢ يناير ٢٠٢٧)
//   • «التأمين يبعد عن المالك دلوقتي خالص» — مفتاح owner_insurance_on (off) + معدل صفر.
//   • عمولة ديزل من العربية = ٧٪ ⇒ المالك = الناولون − ٧٪ · الوكيل ٢٪ × الناولون · ديزل = الباقي.
//   • تأمين الشركة مفتاح مستقل (company_insurance_on = on) بقيمة صفر — السطر موجود ومش إلزامي.
//   • جدول ٤٠ طن (reftariff) بيتقرا من الإعداد مش من الكود.
//
//   node test/INSURANCE-OFF-OWNER-0102.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('insoff0102');
const D = H.D;
const MR = require(path.join(__dirname, '..', 'moneyrule'));
const PL = require(path.join(__dirname, '..', 'pricelayer'));
const TS = require(path.join(__dirname, '..', 'tripsplit'));
const K = require(path.join(__dirname, '..', 'compute'));
const RT = require(path.join(__dirname, '..', 'reftariff'));

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;

// ---------- ١) المفاتيح ----------
const S = D.getSettings() || {};
ok('١) owner_insurance_on مقفول', String(S.owner_insurance_on) === 'off', S.owner_insurance_on);
ok('١) company_insurance_on مفتوح (تأمين الشركة مستقل)', String(S.company_insurance_on) === 'on', S.company_insurance_on);
ok('١) معدل التأمين في الإعدادات = صفر', r2(S.insurance_reserve_pct) === 0, S.insurance_reserve_pct);
ok('١) insuranceReservePct() = ٠', PL.insuranceReservePct() === 0, PL.insuranceReservePct());
ok('١) ownerInsuranceCfg().pct = ٠ (الحقل موجود، النسبة مقفولة)', PL.ownerInsuranceCfg().pct === 0, PL.ownerInsuranceCfg());
ok('١) عمولة ديزل الافتراضية ٧٪', r2(PL.ratesFor('single').comm_pct) === 0.07, PL.ratesFor('single').comm_pct);

// ---------- ٢) أرقام محمد بالحرف: ناولون ١٠٬٠٠٠ ----------
const b = MR.build(10000, {});
ok('٢) العميل ١٠٬٣٠٠ (٣٪ إداري فوق الناولون)', r2(b.client_price) === 10300, b.client_price);
ok('٢) المالك ٩٬٣٠٠ = الناولون − ٧٪', r2(b.owner) === 9300, b.owner);
ok('٢) الوكيل ٢٠٠ = ٢٪ × الناولون', r2(b.agent) === 200, b.agent);
ok('٢) ديزل ٨٠٠ = الباقي', r2(b.diesel) === 800, b.diesel);
ok('٢) التأمين صفر — مفيش خصم على المالك', r2(b.insurance_reserve) === 0, b.insurance_reserve);
ok('٢) الهوية: مالك + تأمين + وكيل + ديزل = العميل', r2(b.owner + b.insurance_reserve + b.agent + b.diesel) === r2(b.client_price), { sum: r2(b.owner + b.insurance_reserve + b.agent + b.diesel), client: b.client_price });

// ---------- ٣) نفس الأرقام على ٤٨٬٠٠٠ ----------
const b48 = MR.build(48000, {});
ok('٣) ٤٨٬٠٠٠: عميل ٤٩٬٤٤٠ · مالك ٤٤٬٦٤٠ · وكيل ٩٦٠ · ديزل ٣٬٨٤٠ · تأمين ٠',
  r2(b48.client_price) === 49440 && r2(b48.owner) === 44640 && r2(b48.agent) === 960 && r2(b48.diesel) === 3840 && r2(b48.insurance_reserve) === 0,
  { client: b48.client_price, owner: b48.owner, agent: b48.agent, diesel: b48.diesel, ins: b48.insurance_reserve });

// ---------- ٤) قسط مسجّل على النقلة: المالك ما بيتأثرش، القسط على ديزل ----------
const s0 = PL.splitPrice(10300, 'single', 10000, 0);
const s5 = PL.splitPrice(10300, 'single', 10000, 200);
ok('٤) بدون قسط: مالك ٩٬٣٠٠ · ديزل ٨٠٠', r2(s0.cost_budget) === 9300 && r2(s0.dizel_take) === 800, { owner: s0.cost_budget, diesel: s0.dizel_take });
ok('٤) بقسط ٢٠٠: المالك زي ما هو ٩٬٣٠٠ (التأمين مش عليه)', r2(s5.cost_budget) === 9300, s5.cost_budget);
ok('٤) بقسط ٢٠٠: القسط بيتخصم من ديزل ⇒ ٦٠٠', r2(s5.dizel_take) === 600, s5.dizel_take);
ok('٤) سطر «تأمين على المالك» = صفر', r2(s5.owner_insurance || 0) === 0, s5.owner_insurance);

// ---------- ٥) تأمين الشركة: السطر موجود بقيمة صفر ومش إلزامي ----------
// رجوع تأمين الشركة = معدل + إعلان إنه مش مقفول (insurance_off=0). مفتاح المالك لوحده مش كفاية.
D.setSetting('insurance_reserve_pct', 0.13); D.setSetting('insurance_off', '0');
try { D.bump(); } catch (e) { }
// الحقل حيّ: المحرك بيرجّع التأمين لما مفتاح الشركة يتفتح والنسبة تتسجل.
const mCo = MR.split(10300, 10000, {});
ok('٥) تأمين الشركة لما يتسجل: المحرك بيرجّعه (١٣٪ × ١٠٬٣٠٠ = ١٬٣٣٩)', r2(mCo.insurance_reserve) === 1339, mCo.insurance_reserve);
ok('٥) التأمين بيتخصم من ديزل مش من المالك', r2(mCo.owner) === 9300 && r2(mCo.diesel) === -539, { owner: mCo.owner, diesel: mCo.diesel });
const sCo = PL.splitPrice(10300, 'single', 10000, 0);
ok('٥) المسار بيرفض لما التأمين يرجع مع مالك ٩٣٪ (ديزل بيطلع سالب)', sCo.ok === false && sCo.code === 'NO_DIESEL_MARGIN', { ok: sCo.ok, code: sCo.code, diesel: sCo.dizel_take });
D.setSetting('insurance_reserve_pct', 0); D.setSetting('insurance_off', '1');
try { D.bump(); } catch (e) { }

// ---------- ٦) جدول ٤٠ طن من الإعداد ----------
ok('٦) البذرة فيها ١١ وجهة', RT.rows().length === 11, RT.rows().length);
const hit0 = RT.lookup({ from_place: 'الصالحية الجديدة', to_place: 'أسيوط', truck_type: 'تريلا فرش (سطحة)', tons: 40 });
ok('٦) أسيوط من البذرة = ٣٨٬٠٠٠', !!hit0 && hit0.price === 38000, hit0 && hit0.price);
D.setSetting('reftariff_rows', JSON.stringify([{ name: 'أسيوط', km: 489.1, price: 41000, alias: ['أسيوط'] }]));
try { D.bump(); } catch (e) { }
const hit1 = RT.lookup({ from_place: 'الصالحية الجديدة', to_place: 'أسيوط', truck_type: 'تريلا فرش (سطحة)', tons: 40 });
ok('٦) بعد تعديل الإعداد: أسيوط = ٤١٬٠٠٠ (الإعداد بيغلب الكود)', !!hit1 && hit1.price === 41000, hit1 && hit1.price);
const miss = RT.lookup({ from_place: 'الصالحية الجديدة', to_place: 'المنصورة', truck_type: 'تريلا فرش (سطحة)', tons: 40 });
ok('٦) وجهة مش في الجدول المعدّل ⇒ مفيش تعريفة (يرجع للمحرك)', miss === null, miss);
D.db.prepare("DELETE FROM settings WHERE k='reftariff_rows'").run();
try { D.bump(); } catch (e) { }

// ---------- ٧) نقلة كاملة عبر compute ----------
const now = D.now();
H.ins('parties', { code: 'CL-IO', type: 'عميل مباشر', name: 'عميل تأمين', status: 'نشط', approval: 'معتمد', credit_limit: 0, created_at: now });
H.ins('offers', { code: 'OF-IO', date: '2026-12-01', client: 'CL-IO', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10300, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', { code: 'OP-IO', offer: 'OF-IO', status: 'تحت التشغيل', start_date: '2026-12-02', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 10300, s_rate: 10000, c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد' });
try { D.bump(); } catch (e) { }
const o = K.computeAll().maps.ops.get('OP-IO');
ok('٧) نصيب المالك على النقلة ٩٬٣٠٠ (كان ٨٬٠٠٠)', r2(o.truck_take) === 9300, o.truck_take);
ok('٧) نصيب ديزل ٨٠٠ (كان ٨٠١)', r2(o.dizel_take) === 800, o.dizel_take);
const lines = (() => { try { const r = TS.splitOf(o); return (r && r.lines) || []; } catch (e) { return null; } })();
if (lines) ok('٧) مفيش سطر owner_insurance في تفكيك النقلة', !lines.some((l) => l && l.k === 'owner_insurance'), lines.map((l) => l && l.k));

console.log('\nINSURANCE-OFF-OWNER-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done && H.done(); } catch (e) { }
process.exit(fail ? 1 : 0);
