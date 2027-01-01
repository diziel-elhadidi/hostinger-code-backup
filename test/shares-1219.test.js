'use strict';
// ============================================================================
// الحصص في الفاتورة (قرار محمد ١٩ ديسمبر ٢٠٢٦): عمولة ديزل · نصيب الوكيل · نصيب مزود الخدمة —
// كل واحدة سطر مستقل، والمجموع ظاهر.
//   node test/shares-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const S = require('../shares');
const SRV = R('server.js');

const op = { code: 'OP-S1', c_cur: 'EGP', s_cur: 'EGP', supplier_price: 10000, commission_amt: 1500, commission_pct: 15 };
const ag = { agent: 'AG-1', pct: 2.5, status: 'accepted' };
const prov = { pct: 5, amt: null, party: 'SP-1' };

const v = S.build(op, ag, prov);
ok(v.lines.length === 3, 'تلات سطور: عمولة ديزل + نصيب الوكيل + نصيب مزود الخدمة');
ok(v.lines[0].kind === 'commission' && v.lines[0].amount === 1500, 'سطر عمولة ديزل = 1500', String(v.lines[0].amount));
ok(v.lines[1].kind === 'agent' && v.lines[1].amount === 250, 'نصيب الوكيل = 2.5% من 10,000 = 250', String(v.lines[1].amount));
ok(v.lines[2].kind === 'provider' && v.lines[2].amount === 500, 'نصيب مزود الخدمة = 5% من 10,000 = 500', String(v.lines[2].amount));
ok(v.total === 2250, 'المجموع ظاهر = 2,250', String(v.total));
ok(v.lines.every(l => l.cur === 'EGP'), 'كل سطر بعملته');

const noAgent = S.build(op, null, null);
ok(noAgent.lines[1].amount === 0 && noAgent.lines[2].amount === 0, 'مفيش وكيل/مزود: السطرين بصفر مش مختفيين');
ok(noAgent.total === 1500, 'المجموع = العمولة لوحدها', String(noAgent.total));

const fixed = S.build(op, ag, { pct: 5, amt: 300, party: 'SP-1' });
ok(fixed.lines[2].amount === 300, 'مزود الخدمة بمبلغ ثابت بيغلب النسبة');

const otherCur = S.build(Object.assign({}, op, { s_cur: 'USD' }), ag, prov);
ok(otherCur.lines[1].amount === 0, 'سعر المورد بعملة مختلفة: مفيش نصيب وكيل بالجنيه');

ok(/provider_pct/.test(R('shares.js')) && /provider_amt/.test(R('shares.js')), 'نصيب مزود الخدمة محفوظ على النقلة');
ok(/require\('\.\/shares'\)\.route/.test(SRV), 'مسارات الحصص متوصلة في السيرفر');
ok(/provider-share/.test(R('shares.js')), 'مسار تسجيل نصيب مزود الخدمة موجود');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
