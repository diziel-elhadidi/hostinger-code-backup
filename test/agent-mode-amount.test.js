'use strict';
// AGENT-MODE-AMOUNT — ٢ يناير ٢٠٢٧ (طلب محمد عبر main: «الوكيل مبلغ أو نسبة»).
// الوكيل كان نسبة بس (agent_commission_pct). بقى له وضعين زي التأمين:
//   agent_mode='percent' (الافتراضي — السلوك القديم بالحرف) | 'amount' ⇒ agent_fixed_amount مبلغ ثابت بالجنيه.
// الشرط: أي إعداد قديم من غير agent_mode يفضل شغال بنفس الأرقام (رجوع للسلوك القديم).
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + ' :: ' + JSON.stringify(d)); } };
const S = { truck_pct: 0.80, admin_fee_pct: 0.03, diesel_pct: 0.07, min_diziel_pct: 0.08, agent_commission_pct: 0.02, insurance_sale_enabled: false, insurance_reserve_pct: 0, vat_rate: 0.14 };

const b = (extra) => MR.build(10000, Object.assign({ hasAgent: true }, S, extra || {}));

const p = b();
ok(p.agent === 200 && p.diesel_net === 1800, 'نسبة (افتراضي): وكيل ٢٠٠ · صافي ديزل ١٬٨٠٠', { a: p.agent, n: p.diesel_net });
ok(p.owner === 8000 && p.closes === true, 'نسبة: المالك ٨٬٠٠٠ والإقفال سليم', { o: p.owner, c: p.closes });

const f = b({ agent_mode: 'amount', agent_fixed_amount: 500 });
ok(f.agent === 500, 'مبلغ ثابت: الوكيل ٥٠٠ (مش ٢٪)', f.agent);
ok(f.diesel_net === 1500, 'مبلغ ثابت: صافي ديزل ٢٬٣٠٠ − ٣٠٠ − ٥٠٠ = ١٬٥٠٠', f.diesel_net);
ok(f.owner === 8000, 'مبلغ ثابت: نصيب المالك ما اتغيّرش (٨٬٠٠٠)', f.owner);

const z = b({ agent_mode: 'amount', agent_fixed_amount: 0 });
ok(z.agent === 0, 'صفر: مفيش وكيل خالص', z.agent);
ok(z.diesel_net === 2000, 'صفر: صافي ديزل بياخد نصيب الوكيل = ٢٬٠٠٠', z.diesel_net);

const back = b({ agent_mode: 'percent', agent_fixed_amount: 500 });
ok(back.agent === 200, 'الرجوع لـpercent بتتجاهل المبلغ الثابت ⇒ ٢٠٠', back.agent);

const big = b({ agent_mode: 'amount', agent_fixed_amount: 3000 });
ok(big.agent === 3000, 'مبلغ أكبر من نصيب ديزل: الوكيل اتسجل ٣٬٠٠٠', big.agent);
ok(Array.isArray(big.warnings) && big.warnings.length > 0, 'مبلغ أكبر من نصيب ديزل: بيطلع تحذير مش سكوت', big.warnings);

console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
