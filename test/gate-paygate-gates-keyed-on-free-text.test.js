'use strict';
// ============================================================================
// GATES-KEYED-ON-FREE-TEXT (paygate.paidFor) — التحصيل المعتمد على النقلة.
//   العيب القديم: الشرط كله (نوع القيد + الحالة المالية + الاعتماد) كان **نص عربي جوه SQL**،
//   فأي فرق في صياغة الحالة (مُعتمد / معتمد / تم الاعتماد) كان بيغيّر النتيجة بصمت.
//   الإصلاح (GATES-179): الاستعلام يرجّع الحالة الخام، والقرار في JS بمفتاح واحد
//   (statuskeys.resolveStatusKey) — والحالة المجهولة **مش** متحصّلة (فشل مغلق).
//   المطلوب إثباته هنا: (١) الاعتماد بكل صيغه العربية بيتحسب · (٢) الحالة المجهولة مش بتتحسب ·
//   (٣) القيد الملغي (void) مش بيتحسب · (٤) نوع قيد تاني مش بيتحسب · (٥) الاستعلام نفسه مفيهوش
//   نص عربي (الرجوع للنص = انحدار).
//   مصدر القرار: بند القايمة GATES-KEYED-ON-FREE-TEXT / paygate.js:45 (٢٨ ديسمبر ٢٠٢٦) +
//   تعليق GATES-179 فوق الاستعلام في paygate.js.
//   node test/gate-paygate-gates-keyed-on-free-text.test.js
// ============================================================================
const H = require('./_evharness').boot('paygate-keyed');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'GATES-KEYED-ON-FREE-TEXT: ' + l, x);
const path = require('node:path');
const fs = require('node:fs');
const D = H.D, ins = H.ins;
const PG = require('../paygate');

ins('parties', { code: 'CL-PG', type: 'عميل مباشر', name: 'عميل البوابة', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('offers', { code: 'OF-PG', date: '2026-12-01', client: 'CL-PG', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 9000, tons: 20 });
ins('operations', { code: 'OP-PG', offer: 'OF-PG', status: 'تحت التشغيل', start_date: '2026-12-02', tons: 20, client_price: 9000, c_cur: 'EGP' });
const comp = { maps: { ops: new Map([['OP-PG', { code: 'OP-PG', offer: 'OF-PG', status: 'تحت التشغيل', client_price: 9000, c_cur: 'EGP' }]]) }, R: { operations: [] } };
// نوع قيد التحصيل من نفس الثوابت اللي الكود بيستخدمها
const ledgerType = require('../statuses').ST.LEDGER_CLIENT_COLLECT;
H.ok(!!ledgerType, 'ثابت نوع قيد تحصيل العميل موجود في statuses (LEDGER_CLIENT_COLLECT)', ledgerType);

const addLedger = (doc, net, review, extra) => ins('ledger', Object.assign({ doc_no: doc, operation: 'OP-PG', offer: 'OF-PG', net: net, currency: 'EGP', type: ledgerType, review: review, void: 'لا' }, extra || {}));

// ١) الاعتماد بكل صيغه العربية = متحصّل
for (const [i, rv] of ['معتمد', 'مُعتمد', 'تم الاعتماد', 'تمت الموافقة'].entries()) addLedger('PG-OK-' + i, 1000, rv);
const r1 = PG.paidFor(comp, 'OP-PG');
H.ok(Number(r1.collected) === 4000, 'الاعتماد بكل صيغه العربية بيتحسب (٤ × ١٠٠٠)', r1);

// ٢) الحالة المجهولة مش متحصّلة — فشل مغلق
addLedger('PG-UNK', 5000, 'حالة مخترعة');
const r2 = PG.paidFor(comp, 'OP-PG');
H.ok(Number(r2.collected) === 4000, 'حالة اعتماد مجهولة ما بتتحسبش (لسه ٤٠٠٠)', r2);

// ٣) قيد ملغي مش بيتحسب حتى لو معتمد
addLedger('PG-VOID', 3000, 'معتمد', { void: 'نعم' });
const r3 = PG.paidFor(comp, 'OP-PG');
H.ok(Number(r3.collected) === 4000, 'القيد الملغي ما بيتحسبش', r3);

// ٤) نوع قيد تاني مش بيتحسب
addLedger('PG-OTHER', 2000, 'معتمد', { type: 'مصروف' });
const r4 = PG.paidFor(comp, 'OP-PG');
H.ok(Number(r4.collected) === 4000, 'قيد من نوع تاني ما بيتحسبش كتحصيل', r4);

// ٥) الرجوع للنص العربي جوه SQL = انحدار
const src = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
const sqlStart = src.indexOf('function paidFor');
const sqlBlock = src.slice(sqlStart, src.indexOf('return { own', sqlStart));
H.ok(!/[\u0600-\u06FF]/.test(sqlBlock), 'الاستعلام/الفلتر مفيهوش نص عربي (القرار بمفتاح حالة)', sqlBlock.slice(0, 120));

const _f = H.T.fail.length;
console.log('\n' + (_f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + _f);
process.exit(_f ? 1 : 0);
