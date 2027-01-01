'use strict';
// test/uj-money-gates.test.js — UJ-PAYOUT-FAILCLOSED · UJ-MOVE-GATE-ONE · UJ-MOVE-GATE-WIRE · UJ-MOVE-CLIENT-TYPE · UJ-CUSTODY-CAP
// قرار محمد 2026-12-22: الحارس يفضل مقفول عند العطل · بوابة التحرك تمسك مسار السائق كمان ·
// قاعدة العربون على العميل الفرد بس · وسقف عهدة التشغيل = الأقل بين ٦٠٪ من الأجرة والمتحصّل.
require('./_harness').prepare('money-gates');
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
function ok(c, label, extra) { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } }

// ---------- ١) payoutgate: مقفول عند العطل ----------
const PG = require(path.join(__dirname, '..', 'payoutgate'));
let row = null;
PG.setDb({ db: { prepare: () => ({ get: () => row }) }, getSettings: () => ({ payout_gate_mode: 'block' }) });

row = null;
let r = PG.check('OP-X');
ok(r.ok === false && r.why === 'NO_OP', 'payoutgate: النقلة مش مقروءة → مقفول', JSON.stringify(r));
r = PG.check('OP-X');
ok(r.mode === 'block', 'payoutgate: الوضع block افتراضي');

row = { code: 'OP-X', status: 'ملغاة', sinv: 5000, s_cur: 'جنيه' };
r = PG.check('OP-X');
ok(r.ok === false && r.why === 'CANCELED', 'payoutgate: نقلة ملغاة → مقفول', JSON.stringify(r));

row = { code: 'OP-X', status: 'مكتملة', sinv: 0, s_cur: 'جنيه' };
r = PG.check('OP-X');
ok(r.ok === false && r.why === 'NO_AMOUNT', 'payoutgate: مفيش مستحق محسوب → مقفول', JSON.stringify(r));

// ---------- ٢) paygate.checkMove ----------
const P = require(path.join(__dirname, '..', 'paygate'));
const mkComp = (o) => ({ maps: { ops: new Map(o ? [[o.code, o]] : []) } });

r = P.checkMove('NOPE', mkComp(null));
ok(r.ok === false && r.why === 'NO_OP', 'checkMove: نقلة مش موجودة → مقفول', JSON.stringify(r));

r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'ملغاة', client_price: 10000, c_class: 'فرد' }));
ok(r.ok === false && r.why === 'CANCELED', 'checkMove: نقلة ملغاة → مقفول', JSON.stringify(r));

r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'في الطريق', client_price: 10000, c_class: 'شركة' }));
// قرار محمد ٢٨ ديسمبر (282241170): الإعفاء = فئة شركة **+ بيانات كاملة ١٠٠٪**. شركة بلا توثيق كامل
// وبلا قبول شروط دفع مسجّل ⇒ مقفولة (وقرار main ١ يناير: الترتيب إعفاء يدوي → قبول شروط → عربون).
ok(r.ok === false && r.why !== 'CLIENT_EXEMPT', 'checkMove: شركة بلا توثيق ١٠٠٪ → مش معفية', JSON.stringify(r));
// قرار محمد ١٩ ديسمبر (٢٠٢٦/١٢/٠٧٠): الإعفاء «شركة أو المصنع الكبير الموثوق» بس.
// التوقع القديم كان مقاول/مكتب معفيين — اتغيّر لأنهم مش في قراره: بيدفعوا.
r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'جديد', client_price: 10000, c_class: 'مقاول' }));
// قرار محمد ١ يناير ٢٠٢٧ («٢٠٦٠٠»): الإداري ٣٪ **فوق** سعر العميل — العربون ١٠٪ على ١٠٬٣٠٠ = ١٬٠٣٠.
ok(r.ok === false && r.required === 1030, 'checkMove: مقاول بيدفع ١٠٪ من الإجمالي شامل الإداري (مش معفي)', JSON.stringify({ ok: r.ok, why: r.why, req: r.required }));
r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'جديد', client_price: 10000, c_class: 'مكتب' }));
ok(r.ok === false && r.required === 1030, 'checkMove: مكتب بيدفع (مش معفي)', JSON.stringify({ ok: r.ok, why: r.why, req: r.required }));
r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'جديد', client_price: 10000, c_class: 'مصنع' }));
// قرار ٢٨ ديسمبر: «١٠٠٪ بس تعفي» ضيّق قرار ١٩ ديسمبر وطلّع «مصنع» من الإعفاء.
ok(r.why !== 'CLIENT_EXEMPT', 'checkMove: مصنع مش معفي — اتشال بقرار ٢٨ ديسمبر', JSON.stringify(r));
// ٢٢ ديسمبر ٢٠٢٦ (PAY-GATE-FAIL-CLOSED، قرار main): «الفاضي مش إعفاء».
// قبل كده كان الشرط cls !== 'فرد' → أي فئة تانية بما فيها الفاضي معفية. دلوقتي الإعفاء
// قايمة فئات معروفة ومكتوبة (شركة · مصنع — قرار محمد ١٩ ديسمبر)، والفاضي بيدفع زي الفرد.
r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'جديد', client_price: 10000, c_class: '' }));
ok(r.why !== 'CLIENT_EXEMPT', 'checkMove: تصنيف فاضي → مش معفي (بيدفع)', JSON.stringify(r));

r = P.checkMove('OP1', mkComp({ code: 'OP1', status: 'جديد', client_price: 10000, c_class: 'فرد' }));
ok(r.ok === false && r.missing > 0, 'checkMove: فرد من غير تحصيل → مقفول', JSON.stringify(r));
ok(r.pct === 10 && r.required === 1030, 'checkMove: المطلوب = ١٠٪ من الإجمالي شامل الإداري ٣٪ (قرار محمد «٢٠٦٠٠»)', JSON.stringify({ pct: r.pct, required: r.required }));

// ---------- ٣) الربط على المسارين ----------
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const STG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
ok(/if \(to === 'في الطريق'\) require\('\.\/paygate'\)\.guardMove\(cur\.code, u, b\)/.test(DRV), 'driver.js: بوابة التحرك متوصلة على مسار السائق');
ok(/require\('\.\/paygate'\)\.guardMove\(o\.code, u, b\)/.test(STG), 'stages.js: نفس الحارس على مسار الإدارة');
const PG_SRC = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
ok((PG_SRC.match(/function checkMove\(/g) || []).length === 1, 'paygate.js: checkMove واحدة بس (كانت مكررة)');
ok((PG_SRC.match(/function guardMove\(/g) || []).length === 1, 'paygate.js: guardMove واحدة بس (كانت مكررة)');
ok(/const m = moveMode\(\);\n  if \(m === 'off'\) return \{ ok: true, why: 'OFF', mode: m \};\n  if \(!comp\)/.test(PG_SRC), 'checkMove بتقرا moveMode مش mode');
ok(/require\('\.\/gateoverride'\)\.decide\(/.test(PG_SRC) && !/u && u\.role\) \|\| ''\) === 'admin'/.test(PG_SRC), 'التجاوز بصلاحية شخصية صريحة (أمر-٢٧٧) — مش حق تلقائي لمدير النظام');

// ---------- ٤) سقف العهدة ----------
const C = require(path.join(__dirname, '..', 'custodycap'));
const comp = { maps: { ops: new Map([['OP1', { code: 'OP1', client_price: 10000, c_class: 'فرد' }]]) } };
const paid = () => ({ collected: 8000 });
let c = C.check({ amount: 5000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === true && c.cap === 6000, 'عهدة ٥٬٠٠٠ على نقلة ١٠٬٠٠٠ ومتحصّل ٨٬٠٠٠ → مسموحة (السقف ٦٬٠٠٠)', JSON.stringify(c));
c = C.check({ amount: 7000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === false && c.why === 'OVER_PCT' && c.cap === 6000, 'عهدة ٧٬٠٠٠ → مرفوضة بحد ٦٠٪', JSON.stringify(c));
c = C.check({ amount: 5000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: () => ({ collected: 2000 }) });
ok(c.ok === false && c.why === 'OVER_COLLECTED' && c.cap === 2000, 'العميل دفع ٢٠٪ بس → السقف ٢٬٠٠٠ والمتحصّل هو الحاكم', JSON.stringify(c));
c = C.check({ amount: 2000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: () => ({ collected: 2000 }) });
ok(c.ok === true && c.cap === 2000, 'عهدة = المتحصّل بالظبط → مسموحة', JSON.stringify(c));
// حد الـ٦٠٪ بالظبط مسموح، وأي زيادة عليه (ولو قرش) مرفوضة — السقف مقاس مش تقريبي
c = C.check({ amount: 6000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === true && c.cap === 6000, 'عهدة = ٦٠٪ بالظبط (٦٬٠٠٠) → مسموحة', JSON.stringify(c));
c = C.check({ amount: 6000.01, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === false && c.why === 'OVER_PCT' && c.cap === 6000, 'قرش واحد فوق ٦٠٪ → مرفوضة', JSON.stringify(c));
c = C.check({ amount: 5000, side: 'العميل فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === true && c.why === 'NOT_A_PAYOUT', 'عهدة «العميل فقط» (مبلغ داخل) → مفيش سقف', JSON.stringify(c));
c = C.check({ amount: 5000, side: 'المورد فقط', operation: 'NOPE' }, { comp, paidFor: paid });
ok(c.ok === false && c.why === 'NO_OP', 'نقلة مش مقروءة → العهدة مقفولة', JSON.stringify(c));
c = C.check({ amount: 5000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: () => { throw new Error('x'); } });
ok(c.ok === false && c.why === 'PAID_UNKNOWN', 'المتحصّل مش معروف → مقفولة', JSON.stringify(c));
const compNoPrice = { maps: { ops: new Map([['OP1', { code: 'OP1', client_price: 0 }]]) } };
c = C.check({ amount: 5000, side: 'المورد فقط', operation: 'OP1' }, { comp: compNoPrice, paidFor: paid });
ok(c.ok === false && c.why === 'NO_PRICE', 'سعر العميل مش محسوب → مقفولة', JSON.stringify(c));
let threw = false;
try { C.assert({ amount: 99999, side: 'المورد فقط', operation: 'OP1' }, null, { comp, paidFor: paid }); } catch (e) { threw = e.status === 400 && e.code === 'CUSTODY_CAP'; }
ok(threw, 'assert بيرمي 400 بكود CUSTODY_CAP');

// ---------- ٥) الوصل في السيرفر ----------
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/if \(e === 'custody'\) \{[\s\S]{0,500}?custodycap'\)\.assert\(/.test(SRV), 'server.js: السقف مفروض جوه prepare قبل الحفظ — إنشاء وتعديل (CUSTODY-NO-CAP ٢/٢)');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
