'use strict';
// CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION — بند 81 (مسار المحاسب والمراجع)
//   التشخيص: «سقف العهدة = الأقل بين ٦٠٪ والمتحصّل — مفيش عهدة قبل تحصيل».
//   التحقق: ده **مقصود** — قرار محمد 217817210: عهدة التشغيل مسموحة بشرطين مع بعض والأقل هو السقف:
//   (١) ≤ ٦٠٪ من أجرة النقلة للعميل قبل الضريبة، (٢) ≤ المتحصّل المعتمد. وكل «مش عارف» = مقفول.
//   الاختبار بيثبت السلوك على الكود الحالي (custodycap.js) — مش بيغيّر أي قاعدة فلوس.
//   node test/custody-cap-blocks-before-collection.test.js
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const audits = [];
stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }) }, audit: (u, a, e, c, d) => audits.push({ a, c, d }), getSettings: () => ({}), noTest: () => '', now: () => '2026-12-25T09:00:00Z' });
stub('../compute', { computeAll: () => ({ maps: { ops: new Map() } }) });
const CC = require('../custodycap');

const comp = { maps: { ops: new Map([['OP-1', { code: 'OP-1', client_price: 10000 }]]) } };
const deps = (paid) => ({ comp, paidFor: () => ({ collected: paid }) });

// ١) السقف = الأقل بين ٦٠٪ (٦٠٠٠) والمتحصّل
const a = CC.check({ amount: 6000, side: 'المورد فقط', operation: 'OP-1' }, deps(10000));
ok(a.ok === true, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: عهدة ٦٠٠٠ على نقلة ١٠٠٠٠ ومتحصّل ١٠٠٠٠ = مسموحة');
eq(a.pctCap, 6000, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: سقف ٦٠٪ = ٦٠٠٠');
eq(a.cap, 6000, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: السقف الفعلي = الأقل = ٦٠٠٠');

const b = CC.check({ amount: 6001, side: 'المورد فقط', operation: 'OP-1' }, deps(10000));
ok(b.ok === false, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: ٦٠٠١ مرفوضة (فوق ٦٠٪)');
same(b.why, 'OVER_PCT', 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: السبب OVER_PCT');

// ٢) المتحصّل هو السقف الأقل لما يكون أقل من ٦٠٪
const c = CC.check({ amount: 5001, side: 'المورد فقط', operation: 'OP-1' }, deps(5000));
ok(c.ok === false && c.why === 'OVER_COLLECTED', 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: ٥٠٠١ مرفوضة لأن المتحصّل ٥٠٠٠ (OVER_COLLECTED)');
eq(c.cap, 5000, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: السقف بقى المتحصّل ٥٠٠٠');
ok(CC.check({ amount: 5000, side: 'المورد فقط', operation: 'OP-1' }, deps(5000)).ok === true, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: ٥٠٠٠ بالظبط مسموحة');

// ٣) صفر تحصيل = صفر عهدة (ده بالظبط «مفيش عهدة قبل تحصيل» — قرار محمد)
const z = CC.check({ amount: 1, side: 'المورد فقط', operation: 'OP-1' }, deps(0));
ok(z.ok === false, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: مفيش عهدة قبل تحصيل (سقف صفر)');
eq(z.cap, 0, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: السقف = صفر لما المتحصّل صفر');

// ٤) «مش عارف» = مقفول
const u1 = CC.check({ amount: 100, side: 'المورد فقط', operation: 'OP-1' }, { comp, paidFor: () => ({ collected: null }) });
ok(u1.ok === false, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: المتحصّل مجهول = مقفول (سقف صفر)');
same(u1.cap, 0, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: المتحصّل المجهول بيتحول لسقف صفر (مفيش فتح على العميان)');
const u2 = CC.check({ amount: 100, side: 'المورد فقط', operation: 'OP-NONE' }, deps(1000));
ok(u2.ok === false && u2.why === 'NO_OP', 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: نقلة مش مقروءة = مقفول');
const u3 = CC.check({ amount: 100, side: 'المورد فقط', operation: 'OP-1' }, { comp: null, paidFor: () => ({ collected: 1000 }) });
ok(u3.ok === false, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: الحساب مش متاح = مقفول (مش فتح)');
same(u3.why, 'NO_OP', 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: من غير حساب مفيش نقلة تتقرا ⇒ NO_OP مقفول');

// ٥) الاستثناء الوحيد: العهدة اللي بتتخصم من العميل بس (مش صرف) — مسموحة وبتتسجل في التدقيق
const ex = CC.check({ amount: 9000, side: 'العميل فقط', operation: 'OP-1' }, deps(0), { username: 'acc1' });
ok(ex.ok === true, 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: العهدة الخصم من العميل مش صرف = مفيش سقف');
ok(audits.some((x) => x.a === 'custody_cap_exempt'), 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: الاستثناء بيتسجل في التدقيق (مش صامت)');

// ٦) المصدر: السقف ٦٠٪ ونفس تعريف المتحصّل بتاع paygate
const SRC = require('node:fs').readFileSync(path.join(__dirname, '..', 'custodycap.js'), 'utf8');
ok(/MAX_PCT = 0\.6/.test(SRC), 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: النسبة ٦٠٪ من قرار محمد (مفيش رقم تاني)');
ok(/require\('\.\/paygate'\)\.paidFor/.test(SRC), 'CUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: المتحصّل بنفس تعريف paygate الواحد (مفيش تعريف تاني)');

console.log(fails ? `\n${fails} فشل` : '\nCUSTODY-CAP-BLOCKS-BEFORE-COLLECTION: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
